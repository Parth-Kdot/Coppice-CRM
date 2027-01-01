import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as cronGet } from "@/app/api/cron/purge-previous-versions/route";
import { auth } from "@/lib/auth";
import { dbNow } from "@/lib/claims";
import { deleteUnusedClients } from "@/lib/cleanup";
import { prisma } from "@/lib/db";
import { createDemoWorkspace, DEMO_ASSISTANTS, DEMO_SITEWIDE_KEY, DEMO_SLUG_PREFIX, DEMO_TTL_MS, networkOf, takeDemoSlot } from "@/lib/demo/create";
import { appUrl } from "@/lib/mcp/config";
import { resetAndSeed } from "./helpers/seed";

// The daily cleanup (lib/cleanup.ts), and the demo's hourly counts outliving Better Auth's own.

const DAY = 24 * 60 * 60 * 1000;
const cron = () => cronGet(new Request("http://localhost/api/cron/purge-previous-versions"));
const ago = (days: number) => new Date(Date.now() - days * DAY);
const client = (clientId: string, createdAt: Date) =>
  prisma.oauthClient.create({ data: { id: clientId, clientId, createdAt, scopes: [], redirectUris: [], postLogoutRedirectUris: [], grantTypes: [], responseTypes: [], contacts: [] } });
const clientIds = async () => (await prisma.oauthClient.findMany({ select: { clientId: true }, orderBy: { clientId: "asc" } })).map((c) => c.clientId);

beforeEach(async () => {
  delete process.env.CRON_SECRET;
  await resetAndSeed();
  await prisma.oauthClient.deleteMany();
  await prisma.rateLimit.deleteMany();
});
afterAll(async () => {
  await prisma.oauthClient.deleteMany();
  await prisma.$disconnect();
});

describe("the daily cleanup", () => {
  it("deletes demo copies past their time with their people, and leaves live copies and real workspaces", async () => {
    const old = await createDemoWorkspace();
    const live = await createDemoWorkspace();
    if (!old || !live) throw new Error("no copies");
    await prisma.workspace.update({ where: { id: old.workspaceId }, data: { slug: `${DEMO_SLUG_PREFIX}${Date.now() - DEMO_TTL_MS - 60_000}-old` } });
    await prisma.user.updateMany({ data: { createdAt: ago(1) } });
    expect((await cron()).status).toBe(204);
    const left = (await prisma.workspace.findMany({ select: { id: true } })).map((w) => w.id).sort();
    expect(left).toEqual(["a", "b", live.workspaceId].sort());
    expect(await prisma.user.findUnique({ where: { id: old.userId } })).toBeNull();
    expect(await prisma.user.findUnique({ where: { id: live.userId } })).not.toBeNull();
  });

  it("deletes assistants that registered over a week ago and that nobody allowed", async () => {
    await client("old-unused", ago(8));
    await client("new-unused", ago(6));
    await client("old-allowed", ago(8));
    await client("old-with-token", ago(8));
    await client(DEMO_ASSISTANTS[0].clientId, ago(8));
    await prisma.oauthConsent.create({ data: { id: "c1", clientId: "old-allowed", userId: "ownerA", scopes: [], createdAt: ago(8), updatedAt: ago(8) } });
    await prisma.oauthRefreshToken.create({ data: { id: "r1", token: "t", clientId: "old-with-token", userId: "ownerA", scopes: [], expiresAt: ago(-1), createdAt: ago(8) } });
    expect(await deleteUnusedClients(await dbNow())).toBe(1);
    expect(await clientIds()).toEqual([DEMO_ASSISTANTS[0].clientId, "new-unused", "old-allowed", "old-with-token"].sort());
  });

  it("deletes sign-ins that ran out over a day ago, except one an assistant's token came from", async () => {
    const session = (id: string, expiresAt: Date) => prisma.session.create({ data: { id, token: id, userId: "ownerA", expiresAt } });
    await session("expired", ago(2));
    await session("just-expired", ago(0.5));
    await session("live", ago(-3));
    await session("expired-with-token", ago(2));
    await client("connected", ago(1));
    await prisma.oauthRefreshToken.create({ data: { id: "r2", token: "t2", clientId: "connected", userId: "ownerA", sessionId: "expired-with-token", scopes: [], expiresAt: ago(-20), createdAt: ago(8) } });
    await cron();
    expect((await prisma.session.findMany({ select: { id: true } })).map((s) => s.id).sort()).toEqual(["expired-with-token", "just-expired", "live"]);
  });

  it("one step failing is logged and answered with 500, and the others still run", async () => {
    await client("old-unused", ago(8));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = vi.spyOn(prisma.workspace, "deleteMany").mockRejectedValueOnce(new Error("no"));
    expect((await cron()).status).toBe(500);
    expect(log).toHaveBeenCalledWith("Daily cleanup of demo copies failed", expect.any(Error));
    expect(await clientIds()).toEqual([]);
    broken.mockRestore();
    log.mockRestore();
  });
});

describe("the demo's hourly counts", () => {
  const getOk = (ip: string) => auth.handler(new Request(new URL("/api/auth/ok", appUrl()), { headers: { "x-forwarded-for": ip } }));
  const age = (where: object, ms: number) => prisma.rateLimit.updateMany({ where, data: { lastRequest: BigInt(Date.now() - ms) } });

  it("survive Better Auth deleting its own old rows", async () => {
    await takeDemoSlot("203.0.113.7", await dbNow());
    await age({}, 50 * 60_000);
    // A window that ends and starts again is when Better Auth deletes old rows.
    await getOk("203.0.113.8");
    await age({ key: { contains: "203.0.113.8" } }, 20_000);
    await prisma.rateLimit.create({ data: { id: "stale", key: "stale", count: 1, lastRequest: BigInt(Date.now() - 2 * 60 * 60_000) } });
    await getOk("203.0.113.8");
    await vi.waitFor(async () => expect(await prisma.rateLimit.findUnique({ where: { key: "stale" } })).toBeNull());
    expect(await prisma.rateLimit.findUnique({ where: { key: DEMO_SITEWIDE_KEY } })).toMatchObject({ count: 1 });
    expect(await prisma.rateLimit.findUnique({ where: { key: "try:203.0.113.7" } })).toMatchObject({ count: 1 });
  });

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:0DB8:0001:0002::9", "2001:db8:1:2::/64"],
    ["2001:db8::9", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["unknown", "unknown"],
  ])("%s counts as %s", (ip, network) => expect(networkOf(ip)).toBe(network));
});
