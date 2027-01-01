import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client, type PoolConfig, type QueryConfig } from "pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";

// One PrismaClient per server process. Each client owns a connection pool, so
// creating one per request would quickly exhaust the database's connections.
//
// In development, Next.js re-runs modules on every hot reload. Storing the client
// on globalThis keeps a single instance across reloads instead of leaking pools.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Connection settings for the app's pool. Locally that's just DATABASE_URL. In production,
// DATABASE_CA_CERT holds Supabase's public root certificate: the connection is encrypted and the
// app checks it is really talking to Supabase (not someone in between). We pass the certificate
// here instead of using sslmode in the URL, because Node doesn't trust Supabase's own CA by default.
export function connectionConfig(env: Record<string, string | undefined> = process.env): PoolConfig {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  }
  const ca = env.DATABASE_CA_CERT?.replace(/\\n/g, "\n").trim();
  if (!ca) return { connectionString };
  if (!ca.startsWith("-----BEGIN CERTIFICATE-----")) {
    throw new Error("DATABASE_CA_CERT must be the PEM certificate text, starting with -----BEGIN CERTIFICATE-----.");
  }
  // An sslmode in the URL would override the settings below, silently dropping the CA check.
  if (/[?&]sslmode=/i.test(connectionString)) {
    throw new Error("Remove sslmode from DATABASE_URL: with DATABASE_CA_CERT set, the app configures verified SSL itself.");
  }
  return { connectionString, ssl: { ca, rejectUnauthorized: true } };
}

// How many connections one server instance may hold at once. pg's own default is 10; on Vercel
// every instance has its own pool, and Supabase's transaction pooler shares a fixed number of
// connections between all of them, so each instance keeps to 5 unless DATABASE_POOL_MAX says
// otherwise (a whole number from 1 to 50). A request that finds the pool full waits for a free
// connection (withTenant's maxWait) rather than failing at once.
export const DEFAULT_POOL_MAX = 5;
export function poolMax(env: Record<string, string | undefined> = process.env): number {
  const raw = env.DATABASE_POOL_MAX?.trim();
  if (!raw) return DEFAULT_POOL_MAX;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 50) {
    throw new Error("DATABASE_POOL_MAX must be a whole number from 1 to 50.");
  }
  return n;
}

// How long a request waits for a database connection before it fails. pg's default is to wait
// forever, so when Supabase is paused or unreachable a page would hang until Vercel kills it. This
// matches withTenant's maxWait below, so a busy pool and a dead database fail on the same clock.
export const CONNECT_TIMEOUT_MS = 10_000;

// How long an unused connection stays open. Vercel freezes an instance between requests, and the
// pooler drops a connection that sat through a freeze, so the next query on it failed with
// "Connection terminated". Closing idle connections after 5 seconds means a thawed instance
// usually opens fresh ones instead (pg's default is 10 seconds).
export const IDLE_TIMEOUT_MS = 5_000;

// A transaction withTenant is about to open, and whether its BEGIN has gone out with the tenant on it.
const opening = new AsyncLocalStorage<{ tenant: Tenant; told: boolean }>();

// Sends withTenant's BEGIN and its set_config as one message, which saves a round trip on every read and
// write of workspace data. Only the first BEGIN of a withTenant call is changed; if it ever isn't (a
// Prisma update that opens transactions another way), withTenant sees that and sets the tenant itself.
class TenantClient extends Client {
  // pg's own signature is a dozen overloads; whatever comes in is passed on as it is.
  override query(...args: unknown[]): never {
    const [query, ...rest] = args as [QueryConfig, ...unknown[]];
    const start = opening.getStore();
    const sent = start && !start.told && query?.text === "BEGIN" ? { ...query, text: `BEGIN; ${setTenant(this, start.tenant)}` } : query;
    if (start && sent !== query) start.told = true;
    return (super.query as (...all: unknown[]) => never).call(this, sent, ...rest);
  }
}
// The ids as quoted literals: a message with two statements can't take parameters.
const setTenant = (client: Client, { userId, workspaceId }: Tenant) =>
  `SELECT set_config('app.user_id', ${client.escapeLiteral(userId)}, true), set_config('app.workspace_id', ${client.escapeLiteral(workspaceId)}, true)`;

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ ...connectionConfig(), Client: TenantClient, max: poolMax(), connectionTimeoutMillis: CONNECT_TIMEOUT_MS, idleTimeoutMillis: IDLE_TIMEOUT_MS }),
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// Who is asking, and about which workspace. A Membership from requireMembership/requireOwner
// fits here directly, which is the intended flow: check membership first, then query.
export type Tenant = { userId: string; workspaceId: string };

// Every read and write of workspace data (companies, contacts, templates, outreach) goes
// through this. It opens a transaction and tells Postgres who the user and workspace are; the
// row-level security policies (prisma/migrations/*_tenant_rls) then only let that transaction
// see and write rows of that workspace, and only if the user is a member. Outside withTenant,
// those tables look empty.
//
// set_config(..., true) lasts only until the transaction ends. That matters with Supabase's
// pooler, which hands the same connection to other requests afterwards. Never use plain SET.
// Keep slow work (AI calls, network requests) outside: the transaction holds a connection.
//
// `isolationLevel: "Serializable"` is for a count followed by an insert that must not race with
// the same thing in parallel (a limit): Postgres then fails all but one of the overlapping
// transactions with a serialization error (Prisma's P2034, see isSerializationFailure), and the
// caller retries or refuses.
export function withTenant<T>(
  tenant: Tenant,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
  options: { isolationLevel?: Prisma.TransactionIsolationLevel } = {},
): Promise<T> {
  // A chosen isolation level has to be set before any query, so those set the tenant as their own step.
  const start = { tenant, told: false };
  const open = options.isolationLevel ? <R,>(work: () => R) => work() : <R,>(work: () => R) => opening.run(start, work);
  return open(() =>
    prisma.$transaction(
      async (tx) => {
        if (!start.told) await tx.$executeRaw`SELECT set_config('app.user_id', ${tenant.userId}, true), set_config('app.workspace_id', ${tenant.workspaceId}, true)`;
        return run(tx);
      },
      // Room for the pooler and network latency to Supabase.
      { maxWait: 10_000, timeout: 15_000, ...options },
    ),
  );
}

// Whether a withTenant transaction failed only because a parallel one won (a serialization
// failure or deadlock), so running it again may succeed. Prisma reports it as P2034, or, from the
// pg driver adapter, as a DriverAdapterError whose cause has kind "TransactionWriteConflict" and
// Postgres's code 40001 (40P01 for a deadlock).
export function isSerializationFailure(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && typeof current === "object" && current !== null; depth++) {
    const e = current as { code?: unknown; kind?: unknown; originalCode?: unknown; cause?: unknown };
    if (e.code === "P2034" || e.kind === "TransactionWriteConflict" || e.originalCode === "40001" || e.originalCode === "40P01") return true;
    current = e.cause;
  }
  return false;
}

// A transaction-scoped advisory lock on `key`, taken as the transaction's first statement so
// two runs of the same work (two imports into one workspace) go one after the other: the second
// waits until the first commits or rolls back, then sees what it wrote. Released with the
// transaction, so nothing can leak it across the pooler.
export async function advisoryXactLock(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

// The most rows private.purge_expired_previous_versions() deletes in one call (its LIMIT in the
// previous_versions migration).
export const PURGE_BATCH = 1000;

// Deletes previous versions (lib/previous-versions.ts) replaced more than an hour ago, in every
// workspace, and returns how many. It is the migration's SECURITY DEFINER function, which can delete
// nothing else, so it needs no withTenant. It runs as one statement of its own, never inside an
// edit's transaction, so it holds no lock an edit could wait on; rows an edit has locked are skipped
// and caught on a later call.
export async function purgeExpiredPreviousVersions(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ purged: number }[]>`SELECT private.purge_expired_previous_versions() AS purged`;
  return row.purged;
}

// Counts one call of `kind` by this person in the current minute (by the database clock) and returns
// how many that makes, and how many seconds are left in the minute. One statement, so calls at the
// same moment are each counted and it costs one round trip; it also deletes the person's rows from
// more than ten minutes ago, so the table stays small. The limits themselves are in
// lib/mcp/rate-limit.ts and lib/write-limits.ts.
export async function countCall(userId: string, kind: string): Promise<{ count: number; secondsLeft: number }> {
  const [row] = await prisma.$queryRaw<{ count: number; secondsLeft: number }[]>`
    WITH swept AS (
      DELETE FROM "McpRateLimit" WHERE "userId" = ${userId} AND "windowStart" < date_trunc('minute', now()) - interval '10 minutes'
    )
    INSERT INTO "McpRateLimit" ("userId", "kind", "windowStart", "count")
    VALUES (${userId}, ${kind}, date_trunc('minute', now()), 1)
    ON CONFLICT ("userId", "kind", "windowStart") DO UPDATE SET "count" = "McpRateLimit"."count" + 1
    RETURNING "count", ceil(60 - extract(second FROM now()))::int AS "secondsLeft"`;
  return row;
}

// Counts one more (or `units` more) under `key` for the whole site (SiteCounter), up to `limit`, in a window that opened at
// `openSince` or later; a count from before that starts again at one. One conditional statement, so of two
// people at the last place only one gets it. Says when a full window opened.
export async function takeSiteSlot(
  tx: Prisma.TransactionClient,
  key: string,
  limit: number,
  now: Date,
  openSince: Date,
  units = 1,
): Promise<{ ok: true } | { ok: false; openedAt: Date | null }> {
  const taken = await tx.$queryRaw<{ count: number }[]>`
    INSERT INTO "SiteCounter" AS s ("key", "windowStart", "count") VALUES (${key}, ${now}::timestamptz, ${units})
    ON CONFLICT ("key") DO UPDATE SET
      "windowStart" = CASE WHEN s."windowStart" >= ${openSince}::timestamptz THEN s."windowStart" ELSE excluded."windowStart" END,
      "count" = CASE WHEN s."windowStart" >= ${openSince}::timestamptz THEN s."count" + ${units} ELSE ${units} END
    WHERE s."windowStart" < ${openSince}::timestamptz OR s."count" + ${units} <= ${limit}
    RETURNING "count"`;
  if (taken.length) return { ok: true };
  const full = await tx.siteCounter.findUnique({ where: { key }, select: { windowStart: true } });
  return { ok: false, openedAt: full?.windowStart ?? null };
}

// For /api/health: whether the database answers a trivial query. Any failure (paused Supabase,
// bad credentials, a full pool past CONNECT_TIMEOUT_MS) counts as down; the reason is logged, not returned.
export async function databaseIsUp(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    console.error("Health check: database did not answer", error);
    return false;
  }
}
