import { cache } from "react";
import type { Channel, Stage, Via } from "@/generated/prisma/client";
import type { Membership } from "@/lib/authz";
import { followUpClosed, followUpHeld } from "@/lib/claim-messages";
import { datesIn } from "@/lib/dates";
import { prisma, withTenant, type Tenant } from "@/lib/db";
import { notFound } from "@/lib/messages";
import { REPLY_STAGES, STAGE_LABELS, TERMINAL_STAGES } from "@/lib/stages";
import type { ActionResult } from "@/lib/validation";
import { datesOf } from "@/lib/workspace-row";
import { Prisma } from "@/generated/prisma/client";

// Everything that touches a claim lives here (only lib/claims.ts writes a claim). A claim says "I'm pitching this
// company": while it's live, nobody else can log outreach on it, move its stage or archive it
// (owners can). Claims expire on their own after the workspace's claim window.
//
// Rules this file keeps:
// - Who wins a claim is decided by one conditional UPDATE, never by reading first in code, so two
//   people clicking at the same moment can never both win.
// - Every expiry check uses the database clock, now() in SQL, never the server's.
// - Logging outreach is one transaction: if the claim check fails, nothing is written.

type Tx = Prisma.TransactionClient;

// The company's claim as the database sees it right now. `live` is worked out by Postgres.
type ClaimRow = {
  stage: Stage;
  archived: boolean;
  claimedById: string | null;
  holderName: string | null;
  claimExpiresAt: Date | null;
  live: boolean;
  // The workspace's time zone, for the day a refusal names.
  timeZone: string;
};

// Reads a company's claim. With `lock`, the row stays locked until the transaction ends, so the
// caller's check and its write can't be split by someone else's change.
async function readClaim(tx: Tx, workspaceId: string, companyId: string, { lock = false } = {}): Promise<ClaimRow | null> {
  const rows = lock
    ? await tx.$queryRaw<ClaimRow[]>`
        SELECT c.stage, c."archivedAt" IS NOT NULL AS archived, c."claimedById", u.name AS "holderName",
               c."claimExpiresAt", (c."claimedById" IS NOT NULL AND c."claimExpiresAt" > now()) AS live,
               (SELECT w."timeZone" FROM public.workspace w WHERE w.id = c."workspaceId") AS "timeZone"
        FROM "Company" c LEFT JOIN "user" u ON u.id = c."claimedById"
        WHERE c.id = ${companyId} AND c."workspaceId" = ${workspaceId}
        FOR UPDATE OF c`
    : await tx.$queryRaw<ClaimRow[]>`
        SELECT c.stage, c."archivedAt" IS NOT NULL AS archived, c."claimedById", u.name AS "holderName",
               c."claimExpiresAt", (c."claimedById" IS NOT NULL AND c."claimExpiresAt" > now()) AS live,
               (SELECT w."timeZone" FROM public.workspace w WHERE w.id = c."workspaceId") AS "timeZone"
        FROM "Company" c LEFT JOIN "user" u ON u.id = c."claimedById"
        WHERE c.id = ${companyId} AND c."workspaceId" = ${workspaceId}`;
  return rows[0] ?? null;
}

const NOT_FOUND = notFound("Company");
const closedMessage = (stage: Stage) => `This company is ${STAGE_LABELS[stage]}, so it can't be claimed.`;
// The short date used everywhere a claim's end is shown: "Nov 21".
const until = (row: ClaimRow) => datesIn(row.timeZone).day(row.claimExpiresAt as Date);

// A live claim by someone else blocks this person, unless they're an owner.
function blockedBy(row: ClaimRow, actor: Membership): string | null {
  if (!row.live || row.claimedById === actor.userId || actor.role === "owner") return null;
  return `${row.holderName} has claimed this company until ${until(row)}. Ask them, or an owner.`;
}

// The database's clock, read once per request: the time for "held until", "expired" and today. Comparing
// against the server's clock instead could disagree with the claim SQL. React's cache shares one
// read between the layout, generateMetadata and the page of the same request; outside a render
// (actions, tests) it simply reads again.
export const dbNow = cache(async (): Promise<Date> => {
  const [clock] = await prisma.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
  return clock.now;
});

// What a page should show for a company's claim, given the database's time (from dbNow) and who
// is looking: nobody holds it, you hold it, someone else holds it, or someone's claim ran out.
export type ClaimState = "free" | "mine" | "theirs" | "expired";
export function claimState(claim: { claimedById: string | null; claimExpiresAt: Date | null }, now: Date, userId: string): ClaimState {
  if (claim.claimedById === null || claim.claimExpiresAt === null) return "free";
  if (claim.claimExpiresAt <= now) return "expired";
  return claim.claimedById === userId ? "mine" : "theirs";
}

// The company page also tells your own expired claim apart from someone else's: it speaks to you
// ("Your claim expired Nov 5") and still offers the log form, since logging renews it.
export type ClaimView = ClaimState | "expired-mine";
export function claimView(claim: { claimedById: string | null; claimExpiresAt: Date | null }, now: Date, userId: string): ClaimView {
  const state = claimState(claim, now, userId);
  return state === "expired" && claim.claimedById === userId ? "expired-mine" : state;
}

// Query filters for "who holds it", so claim rules stay in this file. `now` comes from dbNow().
// Companies this person holds with a claim that hasn't expired:
export const heldBy = (userId: string, now: Date): Prisma.CompanyWhereInput => ({ claimedById: userId, claimExpiresAt: { gt: now } });
// Companies anyone holds with a claim that hasn't expired:
export const heldByAnyone = (now: Date): Prisma.CompanyWhereInput => ({ claimedById: { not: null }, claimExpiresAt: { gt: now } });
// Companies held right now by a member whose name contains `name` ("Riley" finds Riley Chen):
export const heldByNamed = (name: string, now: Date): Prisma.CompanyWhereInput => ({
  claimedBy: { name: { contains: name, mode: "insensitive" } },
  claimExpiresAt: { gt: now },
});
// Companies whose live claim ends after `now` and before `until`, whoever holds it:
export const claimEndingBefore = (now: Date, until: Date): Prisma.CompanyWhereInput => ({ claimedById: { not: null }, claimExpiresAt: { gt: now, lt: until } });
// The claim that ends soonest first.
export const claimEndingFirst: Prisma.CompanyOrderByWithRelationInput = { claimExpiresAt: { sort: "asc", nulls: "last" } };
// Companies nobody else holds right now (free, expired, or held by this person):
// Holder's newest claim first: a claim's end moves forward with each claim and log. Kept here so
// claim fields are only ever named in this file.
export const latestClaimFirst: Prisma.CompanyOrderByWithRelationInput = { claimExpiresAt: "desc" };

export const notHeldByOthers = (userId: string, now: Date): Prisma.CompanyWhereInput => ({
  OR: [{ claimedById: null }, { claimExpiresAt: { lte: now } }, { claimedById: userId }],
});

// A short text that changes when a company is added, edited, claimed, released, logged to or moved, for
// an open board or queue to ask "anything changed?" without being drawn again
// (components/ledger/freshness.tsx). Claims given back by a member who is leaving don't touch updatedAt,
// so the claims are counted too. A page reads it no later than its rows: a change in between then shows
// as a difference.
const stampOf = (workspaceId: string) => Prisma.sql`(
  SELECT concat_ws('.', count(*), count("claimedById"), extract(epoch FROM max("updatedAt"))) FROM "Company" WHERE "workspaceId" = ${workspaceId})`;
export async function boardStamp(tx: Tx, workspaceId: string): Promise<string> {
  const [row] = await tx.$queryRaw<{ stamp: string }[]>`SELECT ${stampOf(workspaceId)} AS stamp`;
  return row.stamp;
}

// ----- The home screen's lists and counts, each read in one query -----
// They follow the same rules as the filters above: nobody holds a company when it was never claimed or
// its claim ran out by `now`, and someone holds it while their claim ends after `now`.

export type QueueListRow = {
  grp: "yours" | "grabs" | "held" | "later" | "needs" | "fresh" | null;
  // How many companies the whole list has, whatever number of them is read.
  n: number;
  id: string;
  name: string;
  stage: Stage;
  nextFollowUpAt: Date | null;
  claimedById: string | null;
  claimExpiresAt: Date | null;
  holderName: string | null;
  note: string | null;
  // Open companies of the workspace with a follow-up still to come, and the soonest. The same on every row.
  comingCount: number;
  comingFirst: Date | null;
  // boardStamp above, from the same moment. The same on every row.
  stamp: string;
};

// Every open company goes into at most one list (lib/queue.ts says what each is for), and the first
// rows of each come back in order: due ones by date, "later" with the undated first and then the newest
// claim. "fresh", and the companies in no list, give one row, for the counts.
export function queueLists(tx: Tx, { userId, workspaceId }: Tenant, now: Date, take: { due: number; held: number; short: number }): Promise<QueueListRow[]> {
  return tx.$queryRaw<QueueListRow[]>`
    WITH company AS (
      SELECT c.id, c.name, c.stage, c."nextFollowUpAt", c."claimedById", c."claimExpiresAt",
             c."nextFollowUpAt" IS NOT NULL AND c."nextFollowUpAt" <= ${now}::timestamptz AS due,
             c."claimedById" IS NULL OR c."claimExpiresAt" <= ${now}::timestamptz AS free,
             c."claimedById" IS NOT NULL AND c."claimExpiresAt" > ${now}::timestamptz AS held
      FROM "Company" c
      WHERE c."workspaceId" = ${workspaceId} AND c."archivedAt" IS NULL AND c.stage NOT IN ('COMMITTED', 'DECLINED')
    ), listed AS MATERIALIZED (
      SELECT c.*, CASE
        WHEN due AND held THEN CASE WHEN "claimedById" = ${userId} THEN 'yours' ELSE 'held' END
        WHEN due AND free THEN 'grabs'
        WHEN held AND "claimedById" = ${userId} THEN 'later'
        WHEN free AND stage = 'NOT_CONTACTED' AND "nextFollowUpAt" IS NULL THEN 'fresh'
        WHEN free AND stage IN ('REPLIED', 'IN_CONVERSATION') THEN 'needs'
        WHEN free AND stage = 'CONTACTED'
          -- Written to, and only by people who have since left.
          AND (
            SELECT count(*) > 0 AND count(m.id) = 0
            FROM "Outreach" o LEFT JOIN public.membership m ON m."userId" = o."senderId" AND m."workspaceId" = ${workspaceId}
            WHERE o."companyId" = c.id AND o."workspaceId" = ${workspaceId})
          THEN 'needs'
        END AS grp
      FROM company c
    ), ranked AS (
      SELECT l.*, count(*) OVER (PARTITION BY grp)::int AS n,
             row_number() OVER (
               PARTITION BY grp
               ORDER BY ("nextFollowUpAt" IS NULL AND grp = 'later') DESC, "nextFollowUpAt" ASC NULLS LAST,
                        CASE WHEN grp = 'later' THEN "claimExpiresAt" END DESC NULLS LAST, name, id
             ) AS place,
             (count(*) FILTER (WHERE "nextFollowUpAt" > ${now}::timestamptz) OVER ())::int AS "comingCount",
             min("nextFollowUpAt") FILTER (WHERE "nextFollowUpAt" > ${now}::timestamptz) OVER () AS "comingFirst"
      FROM listed l
    )
    SELECT r.grp, r.n, r.id, r.name, r.stage, r."nextFollowUpAt", r."claimedById", r."claimExpiresAt", r."comingCount", r."comingFirst", ${stampOf(workspaceId)} AS stamp,
           u.name AS "holderName",
           CASE WHEN r.grp IN ('yours', 'grabs') THEN (
             SELECT o.note FROM "Outreach" o
             WHERE o."companyId" = r.id AND o."workspaceId" = ${workspaceId} AND o.note IS NOT NULL
             ORDER BY o."sentAt" DESC, o.id LIMIT 1) END AS note
    FROM ranked r LEFT JOIN public."user" u ON u.id = r."claimedById"
    WHERE r.place <= CASE WHEN r.grp IN ('yours', 'grabs') THEN ${take.due}::int WHEN r.grp = 'held' THEN ${take.held}::int WHEN r.grp IN ('later', 'needs') THEN ${take.short}::int ELSE 1 END
    ORDER BY r.grp, r.place`;
}

export type WeekCountsRow = {
  outreach: number; companies: number; members: number; prevOutreach: number;
  answers: number; committed: number; declined: number; added: number;
  overdue: number; dueThisWeek: number; liveClaims: number; liveNextWeek: number; freshLeads: number; open: number;
};

// The Monday brief's counts (lib/weekly-brief/facts.ts says what each means). An answer is a move into
// Replied, In conversation or Committed from a stage outside those three, or from Contacted to Declined.
export async function weekCounts(
  tx: Tx,
  { workspaceId }: Tenant,
  at: { now: Date; todayStart: Date; prevStart: Date; lastStart: Date; thisStart: Date; nextStart: Date },
): Promise<WeekCountsRow> {
  const [row] = await tx.$queryRaw<WeekCountsRow[]>`
    SELECT sent.*, moved.*, board.*
    FROM (
      SELECT (count(*) FILTER (WHERE "sentAt" >= ${at.lastStart}::timestamptz))::int AS outreach,
             (count(DISTINCT "companyId") FILTER (WHERE "sentAt" >= ${at.lastStart}::timestamptz))::int AS companies,
             (count(DISTINCT "senderId") FILTER (WHERE "sentAt" >= ${at.lastStart}::timestamptz))::int AS members,
             (count(*) FILTER (WHERE "sentAt" < ${at.lastStart}::timestamptz))::int AS "prevOutreach"
      FROM "Outreach"
      WHERE "workspaceId" = ${workspaceId} AND "sentAt" >= ${at.prevStart}::timestamptz AND "sentAt" < ${at.thisStart}::timestamptz
    ) sent, (
      SELECT (count(DISTINCT "companyId") FILTER (WHERE
               ("toStage" IN ('REPLIED', 'IN_CONVERSATION', 'COMMITTED') AND "fromStage" NOT IN ('REPLIED', 'IN_CONVERSATION', 'COMMITTED'))
               OR ("toStage" = 'DECLINED' AND "fromStage" = 'CONTACTED')))::int AS answers,
             (count(DISTINCT "companyId") FILTER (WHERE "toStage" = 'COMMITTED'))::int AS committed,
             (count(DISTINCT "companyId") FILTER (WHERE "toStage" = 'DECLINED'))::int AS declined
      FROM "StageChange"
      WHERE "workspaceId" = ${workspaceId} AND "changedAt" >= ${at.lastStart}::timestamptz AND "changedAt" < ${at.thisStart}::timestamptz
    ) moved, (
      SELECT (count(*) FILTER (WHERE "createdAt" >= ${at.lastStart}::timestamptz AND "createdAt" < ${at.thisStart}::timestamptz))::int AS added,
             (count(*) FILTER (WHERE going AND "nextFollowUpAt" < ${at.todayStart}::timestamptz))::int AS overdue,
             (count(*) FILTER (WHERE going AND "nextFollowUpAt" >= ${at.todayStart}::timestamptz AND "nextFollowUpAt" < ${at.nextStart}::timestamptz))::int AS "dueThisWeek",
             (count(*) FILTER (WHERE going AND "claimedById" IS NOT NULL AND "claimExpiresAt" > ${at.now}::timestamptz))::int AS "liveClaims",
             (count(*) FILTER (WHERE going AND "claimedById" IS NOT NULL AND "claimExpiresAt" > ${at.nextStart}::timestamptz))::int AS "liveNextWeek",
             (count(*) FILTER (WHERE stage = 'NOT_CONTACTED' AND "nextFollowUpAt" IS NULL AND ("claimedById" IS NULL OR "claimExpiresAt" <= ${at.now}::timestamptz)))::int AS "freshLeads",
             (count(*) FILTER (WHERE going))::int AS open
      FROM (SELECT *, stage NOT IN ('COMMITTED', 'DECLINED') AS going FROM "Company" WHERE "workspaceId" = ${workspaceId} AND "archivedAt" IS NULL) c
    ) board`;
  return row;
}

// Today's date in the workspace's time zone ("2026-10-25"), from the database clock.
export async function dbToday(workspaceId: string): Promise<string> {
  const { dayString } = await datesOf(workspaceId);
  return dayString(await dbNow());
}

// Asked before a move to another time zone: the day it will be there, when that isn't the day it is now.
export async function newTodayIn(workspaceId: string, timeZone: string): Promise<string | null> {
  const now = await dbNow();
  const there = datesIn(timeZone).dayString(now);
  return there === (await datesOf(workspaceId)).dayString(now) ? null : there;
}

// Claims several companies at once, for a demo copy or the sample sheet just imported: the same rule as
// claimCompany below, as one UPDATE. A company it can't have is left as it is. Returns how many were claimed.
export function claimCompanies(actor: Tenant, companyIds: string[]): Promise<number> {
  return withTenant(
    actor,
    (tx) => tx.$executeRaw`
      UPDATE "Company"
      SET "claimedById" = ${actor.userId},
          "claimExpiresAt" = now() + make_interval(days => (SELECT "claimWindowDays" FROM public.workspace WHERE id = ${actor.workspaceId})),
          "claimedVia" = 'APP',
          "updatedAt" = now()
      WHERE id = ANY(${companyIds}) AND "workspaceId" = ${actor.workspaceId}
        AND "archivedAt" IS NULL
        AND stage NOT IN ('COMMITTED', 'DECLINED')
        AND ("claimedById" IS NULL OR "claimExpiresAt" <= now() OR "claimedById" = ${actor.userId})`,
  );
}

// Claims a company for the workspace's claim window. Succeeds if nobody holds it, the claim has
// expired, or you already hold it (which renews it). The whole decision is the WHERE clause of
// one UPDATE: Postgres locks the row, so of two simultaneous claims the second re-checks the
// WHERE after the first commits and changes nothing. Renewing your own claim never shortens it, even
// after an owner made the claim window shorter (Settings says claims keep the end they were given);
// logOutreach follows the same rule. `via` records whether the person claimed in
// the app or through their AI assistant (the MCP server).
export function claimCompany(actor: Tenant, companyId: string, via: Via = "APP"): Promise<ActionResult<{ claimExpiresAt: Date }>> {
  return withTenant(actor, async (tx) => {
    const won = await tx.$queryRaw<{ claimExpiresAt: Date }[]>`
      UPDATE "Company"
      SET "claimedById" = ${actor.userId},
          "claimExpiresAt" = GREATEST(CASE WHEN "claimedById" = ${actor.userId} THEN "claimExpiresAt" END, now() + make_interval(days => (SELECT "claimWindowDays" FROM public.workspace WHERE id = ${actor.workspaceId}))),
          "claimedVia" = ${via}::"Via",
          "updatedAt" = now()
      WHERE id = ${companyId} AND "workspaceId" = ${actor.workspaceId}
        AND "archivedAt" IS NULL
        AND stage NOT IN ('COMMITTED', 'DECLINED')
        AND ("claimedById" IS NULL OR "claimExpiresAt" <= now() OR "claimedById" = ${actor.userId})
      RETURNING "claimExpiresAt"`;
    if (won.length === 1) return { ok: true, data: won[0] };

    // Lost: say why, and who holds it.
    const row = await readClaim(tx, actor.workspaceId, companyId);
    if (!row || row.archived) return NOT_FOUND;
    if (TERMINAL_STAGES.includes(row.stage)) return { ok: false, error: closedMessage(row.stage) };
    // Only reachable if the holder released in the instant between the UPDATE and this read, which
    // no test can time reliably, so coverage skips it.
    /* v8 ignore next */
    if (!row.live) return { ok: false, error: "The claim on this company just changed. Try again." };
    return { ok: false, error: `${row.holderName} claimed this first. It's theirs until ${until(row)}.` };
  });
}

// Gives up your own claim. Only works if it's still yours.
export function releaseClaim(actor: Tenant, companyId: string): Promise<ActionResult> {
  return withTenant(actor, async (tx) => {
    const { count } = await tx.company.updateMany({
      where: { id: companyId, workspaceId: actor.workspaceId, claimedById: actor.userId },
      data: { claimedById: null, claimExpiresAt: null },
    });
    return count === 1 ? { ok: true, data: undefined } : { ok: false, error: "You haven't claimed this company." };
  });
}

// An owner clears anyone's claim, for an officer who went quiet.
export function forceRelease(actor: Membership, companyId: string): Promise<ActionResult> {
  return withTenant(actor, async (tx) => {
    if (actor.role !== "owner") return { ok: false, error: "Only an owner can force-release a claim." };
    const { count } = await tx.company.updateMany({
      where: { id: companyId, workspaceId: actor.workspaceId, claimedById: { not: null } },
      data: { claimedById: null, claimExpiresAt: null },
    });
    return count === 1 ? { ok: true, data: undefined } : { ok: false, error: "Nobody has claimed this company." };
  });
}

// Releases every claim a person holds in this workspace: when they're removed or leave, their
// companies shouldn't stay locked until the claims expire. Returns how many were released.
export function releaseClaimsOf(actor: Tenant, userId: string): Promise<number> {
  return withTenant(actor, async (tx) => {
    const { count } = await tx.company.updateMany({
      where: { workspaceId: actor.workspaceId, claimedById: userId },
      data: { claimedById: null, claimExpiresAt: null },
    });
    return count;
  });
}

// One company given back by releaseMarkedClaims, with whoever held it a moment before.
export type ReleasedCompany = { companyId: string; name: string; previousHolderId: string };

// The members of this workspace marked as leaving, and the companies they held, given back in one
// transaction (the owner's "release their claims", from the app or an assistant).
//
// 1. The marked membership rows are locked FOR SHARE, ordered by user id. A person unmarked at the
//    same moment holds the row, so the lock waits for that change and then no longer matches: that
//    person's claims are kept. A change to a locked row that comes after (an unmark, a role change
//    or a removal) waits until this commits. A new mark on a member who was not marked does not
//    wait, and that member is not in the locked set.
// 2. The companies to give back are locked in a subquery, ordered by id (two releases lock in the
//    same order, so they cannot deadlock), and cleared by one UPDATE joined to it. The holder
//    reported for each company is the value that was locked, not an earlier read.
// 3. It clears exactly what releaseClaimsOf clears: claimedById and claimExpiresAt, nothing else,
//    and no history row (a claim has none). A claim that had already run out is cleared too, but
//    not reported: nobody held that company any more.
//
// With refuseWhenEveryone (the assistant's release), the members of the workspace are counted in the
// same transaction, after the lock: when the locked marked rows are every member, nothing is freed
// and everyone is true. A mark committed after the lock is not in the locked set, so that person's
// claims are not freed either way.
//
// All or nothing: if anything fails, no company is freed.
export type MarkedRelease = { marked: { userId: string; name: string }[]; released: ReleasedCompany[]; everyone: boolean };
export function releaseMarkedClaims(actor: Tenant, options: { refuseWhenEveryone?: boolean } = {}): Promise<MarkedRelease> {
  return withTenant(actor, async (tx) => {
    const locked = await tx.$queryRaw<{ userId: string; name: string; createdAt: Date }[]>`
      SELECT m."userId", u.name, m."createdAt"
      FROM public.membership m JOIN public."user" u ON u.id = m."userId"
      WHERE m."workspaceId" = ${actor.workspaceId} AND m."departingAt" IS NOT NULL
      ORDER BY m."userId"
      FOR SHARE OF m`;
    const marked = locked
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.userId < b.userId ? -1 : 1))
      .map((m) => ({ userId: m.userId, name: m.name }));
    if (marked.length === 0) return { marked, released: [], everyone: false };
    if (options.refuseWhenEveryone) {
      const members = await tx.membership.count({ where: { workspaceId: actor.workspaceId } });
      if (marked.length === members) return { marked, released: [], everyone: true };
    }
    const cleared = await tx.$queryRaw<(ReleasedCompany & { live: boolean })[]>`
      UPDATE "Company" c
      SET "claimedById" = NULL, "claimExpiresAt" = NULL
      FROM (
        SELECT id, "claimedById", "claimExpiresAt" > now() AS live FROM "Company"
        WHERE "workspaceId" = ${actor.workspaceId} AND "claimedById" = ANY(${marked.map((m) => m.userId)}::text[])
        ORDER BY id
        FOR UPDATE
      ) before
      WHERE c.id = before.id
      RETURNING c.id AS "companyId", c.name, before."claimedById" AS "previousHolderId", before.live`;
    const released = cleared.filter((c) => c.live).map(({ companyId, name, previousHolderId }) => ({ companyId, name, previousHolderId }));
    return { marked, released, everyone: false };
  });
}

// The follow-up date rule and its time-zone conversion, shared by logOutreach and setFollowUp so the
// two can never disagree. A follow-up is a calendar date from today to a year out, "today" being
// the date in the workspace's time zone by the database clock; it is stored as midnight there.
export const FOLLOW_UP_RANGE_MESSAGE = "Pick a follow-up date from today to a year from now.";
const zoneOf = (workspaceId: string) => Prisma.sql`(SELECT "timeZone" FROM public.workspace WHERE id = ${workspaceId})`;
const followUpAt = (workspaceId: string, followUpOn: string) => Prisma.sql`(${followUpOn}::date)::timestamp AT TIME ZONE ${zoneOf(workspaceId)}`;
async function followUpInRange(tx: Tx, workspaceId: string, followUpOn: string): Promise<boolean> {
  const [{ inRange }] = await tx.$queryRaw<{ inRange: boolean }[]>`
    SELECT ${followUpOn}::date BETWEEN (now() AT TIME ZONE ${zoneOf(workspaceId)})::date
                                   AND (now() AT TIME ZONE ${zoneOf(workspaceId)})::date + 365 AS "inRange"`;
  return inRange;
}
// Whether the text is YYYY-MM-DD and a real calendar day ("2026-02-30" is not). Checked before the
// text reaches Postgres, which would refuse it with an error instead of a message.
export function isCalendarDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

// Settings > Time zone. A follow-up is stored as the midnight its day starts at, so moving the club to
// another zone rewrites every one to the same calendar day's midnight there: what was due Friday is
// still due Friday. So is a last contact date an import wrote as a day; one with a time of day is a
// moment and stays. One transaction, with the workspace row locked, so two changes at once can't both
// convert from the same old zone. Returns false when Postgres doesn't know the zone.
export async function changeTimeZone(owner: Membership, timeZone: string): Promise<boolean> {
  return withTenant(owner, async (tx) => {
    const [row] = await tx.$queryRaw<{ old: string; known: boolean }[]>`
      SELECT "timeZone" AS old, EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = ${timeZone}) AS known
      FROM public.workspace WHERE id = ${owner.workspaceId} FOR UPDATE`;
    if (!row?.known) return false;
    if (row.old === timeZone) return true;
    await tx.$executeRaw`
      UPDATE "Company" SET
        "nextFollowUpAt" = date_trunc('day', "nextFollowUpAt" AT TIME ZONE ${row.old}) AT TIME ZONE ${timeZone},
        "lastContactedAt" = CASE
          WHEN "lastContactedAt" AT TIME ZONE ${row.old} = date_trunc('day', "lastContactedAt" AT TIME ZONE ${row.old})
          THEN ("lastContactedAt" AT TIME ZONE ${row.old}) AT TIME ZONE ${timeZone}
          ELSE "lastContactedAt" END
      WHERE "workspaceId" = ${owner.workspaceId} AND ("nextFollowUpAt" IS NOT NULL OR "lastContactedAt" IS NOT NULL)`;
    await tx.workspace.update({ where: { id: owner.workspaceId }, data: { timeZone } });
    return true;
  });
}

// aiDraftId: the AI draft this outreach sent, if any ("I sent it"), so stats can compare drafted
// and hand-written emails. templateId: the template it was based on, if any, for template stats.
// via: logged in the app (the default) or by the person's AI assistant. clientKey: the log form's
// key for this entry (a UUID); the same key twice logs once.
export type OutreachInput = {
  channel: Channel;
  note: string | null;
  followUpOn: string;
  aiDraftId?: string | null;
  templateId?: string | null;
  via?: Via;
  clientKey?: string | null;
};

// Records that you contacted the company. One transaction:
// 0. With a clientKey that is already logged in this workspace, it was this same entry (a double
//    press, a retry): answer ok with that row and write nothing.
// 1. A conditional UPDATE that only matches if YOU hold the claim: live, or your own that ran out
//    and that nobody has taken since (logging renews it, so you can just log). It sets last
//    contacted and the next follow-up, renews your claim, and moves Not contacted to Contacted. It
//    also returns the stage from before, so the history is right.
// 2. If it matched nothing, return why. Nothing has been written.
// 3. Otherwise add the Outreach row, and a StageChange row if the stage moved. Two submits with the
//    same key at the same moment both reach this step (the row lock orders them); the unique
//    (workspaceId, clientKey) index lets only the first insert, and the second answers ok too.
export function logOutreach(actor: Tenant, companyId: string, input: OutreachInput): Promise<ActionResult<{ outreachId: string }>> {
  return withTenant(actor, async (tx) => {
    const key = input.clientKey ?? null;
    if (key) {
      const done = await tx.outreach.findFirst({ where: { workspaceId: actor.workspaceId, clientKey: key }, select: { id: true, companyId: true } });
      if (done) return done.companyId === companyId ? { ok: true, data: { outreachId: done.id } } : NOT_FOUND;
    }
    // The follow-up must be from today to a year out, "today" being the workspace's date.
    if (!(await followUpInRange(tx, actor.workspaceId, input.followUpOn))) return { ok: false, error: FOLLOW_UP_RANGE_MESSAGE };
    // Only your own draft of this company can be credited.
    if (input.aiDraftId) {
      const draft = await tx.aiDraft.findFirst({
        where: { id: input.aiDraftId, workspaceId: actor.workspaceId, companyId, createdById: actor.userId },
        select: { id: true },
      });
      if (!draft) return { ok: false, error: "That draft wasn't found. Nothing was saved." };
    }
    // Only a template of this workspace that is still in use. Checked here, not left to row-level
    // security alone, so the person gets a clear message instead of a failed insert.
    if (input.templateId) {
      const template = await tx.template.findFirst({
        where: { id: input.templateId, workspaceId: actor.workspaceId, archivedAt: null },
        select: { id: true },
      });
      if (!template) return { ok: false, error: "That template wasn't found, or it's archived. Nothing was saved." };
    }

    const updated = await tx.$queryRaw<{ fromStage: Stage; toStage: Stage }[]>`
      UPDATE "Company" c
      SET "lastContactedAt" = now(),
          "nextFollowUpAt" = ${followUpAt(actor.workspaceId, input.followUpOn)},
          "claimExpiresAt" = GREATEST(c."claimExpiresAt", now() + make_interval(days => (SELECT "claimWindowDays" FROM public.workspace WHERE id = ${actor.workspaceId}))),
          stage = CASE WHEN c.stage = 'NOT_CONTACTED' THEN 'CONTACTED'::"Stage" ELSE c.stage END,
          "updatedAt" = now()
      FROM (SELECT id, stage FROM "Company" WHERE id = ${companyId} AND "workspaceId" = ${actor.workspaceId} FOR UPDATE) before
      WHERE c.id = before.id
        AND c."claimedById" = ${actor.userId}
        AND c."archivedAt" IS NULL AND c.stage NOT IN ('COMMITTED', 'DECLINED')
      RETURNING before.stage AS "fromStage", c.stage AS "toStage"`;

    if (updated.length === 0) {
      const row = await readClaim(tx, actor.workspaceId, companyId);
      if (!row || row.archived) return NOT_FOUND;
      if (TERMINAL_STAGES.includes(row.stage)) return { ok: false, error: `This company is ${STAGE_LABELS[row.stage]}. Nothing was saved.` };
      if (row.live) return { ok: false, error: `${row.holderName} has claimed this company until ${until(row)}. Nothing was saved.` };
      return { ok: false, error: "Claim this company before logging outreach. Nothing was saved." };
    }

    const { fromStage, toStage } = updated[0];
    const data = {
      workspaceId: actor.workspaceId,
      companyId,
      senderId: actor.userId,
      channel: input.channel,
      note: input.note,
      aiDraftId: input.aiDraftId ?? null,
      templateId: input.templateId ?? null,
      via: input.via ?? "APP",
      clientKey: key,
    };
    const [created] = key
      ? await tx.outreach.createManyAndReturn({ data: [data], skipDuplicates: true, select: { id: true } })
      : [await tx.outreach.create({ data, select: { id: true } })];
    if (!created) {
      // The same entry, logged by the submit that held the row lock first.
      const done = await tx.outreach.findFirstOrThrow({ where: { workspaceId: actor.workspaceId, clientKey: key }, select: { id: true } });
      return { ok: true, data: { outreachId: done.id } };
    }
    const outreach = created;
    if (fromStage !== toStage) {
      await tx.stageChange.create({
        data: { workspaceId: actor.workspaceId, companyId, changedById: actor.userId, fromStage, toStage, via: input.via ?? "APP" },
      });
    }
    return { ok: true, data: { outreachId: outreach.id } };
  });
}

// Sets only the next follow-up date of a company: it does not claim, does not renew a claim, does not
// touch last contacted and writes no Outreach row. One conditional UPDATE: the company is in the
// workspace, not archived, not Committed or Declined, and not held by someone else under a live claim
// (compared with now() in SQL; your own claim, an expired one and no claim all pass). The date rule
// and the stored time are logOutreach's (followUpInRange, followUpAt). Owners are not exempt: the
// app lets an owner move a stage past someone's claim, but nobody but the holder logs or reschedules.
//
// A date that really moves is recorded in FollowUpChange, in the same transaction: who moved it, from
// what (null when there was none), to what, and `via` (the app, or the person's assistant). The row is
// locked first, so the "from" date is the one this UPDATE replaced even when two people reschedule at
// the same moment, and the UPDATE still makes the decision. Setting the date it already has, or a
// refusal, writes no row. changedAt is Postgres's clock_timestamp() at the moment of the UPDATE, not
// the transaction's now(): a move that waited for the lock gets a later time than the move it waited
// for, so the history lists them in the order they happened. `changed` says whether a row was written.
//
// followUpOn null takes the date off ("we'll contact you"). toAt can't be empty, so a removal is the row
// whose toAt is its own fromAt, which no move can write; lib/companies.ts reads it back as "to: null".
export function setFollowUp(actor: Tenant, companyId: string, followUpOn: string | null, via: Via = "APP"): Promise<ActionResult<{ nextFollowUpAt: Date | null; changed: boolean }>> {
  return withTenant(actor, async (tx) => {
    if (followUpOn !== null && (!isCalendarDate(followUpOn) || !(await followUpInRange(tx, actor.workspaceId, followUpOn)))) return { ok: false, error: FOLLOW_UP_RANGE_MESSAGE };
    const [before] = await tx.$queryRaw<{ nextFollowUpAt: Date | null }[]>`
      SELECT "nextFollowUpAt" FROM "Company"
      WHERE id = ${companyId} AND "workspaceId" = ${actor.workspaceId}
      FOR UPDATE`;
    const updated = await tx.$queryRaw<{ nextFollowUpAt: Date | null; at: Date }[]>`
      UPDATE "Company"
      SET "nextFollowUpAt" = ${followUpOn === null ? Prisma.sql`NULL` : followUpAt(actor.workspaceId, followUpOn)},
          "updatedAt" = now()
      WHERE id = ${companyId} AND "workspaceId" = ${actor.workspaceId}
        AND "archivedAt" IS NULL
        AND stage NOT IN ('COMMITTED', 'DECLINED')
        AND ("claimedById" IS NULL OR "claimExpiresAt" <= now() OR "claimedById" = ${actor.userId})
      RETURNING "nextFollowUpAt", clock_timestamp() AS at`;
    if (updated.length === 1) {
      const { nextFollowUpAt, at } = updated[0];
      const toAt = nextFollowUpAt ?? before.nextFollowUpAt;
      const changed = before.nextFollowUpAt?.getTime() !== nextFollowUpAt?.getTime();
      if (changed && toAt) {
        await tx.followUpChange.create({
          data: { workspaceId: actor.workspaceId, companyId, changedById: actor.userId, fromAt: before.nextFollowUpAt, toAt, via, changedAt: at },
        });
      }
      return { ok: true, data: { nextFollowUpAt, changed } };
    }

    // Refused: say why. Nothing has been written.
    const row = await readClaim(tx, actor.workspaceId, companyId);
    if (!row || row.archived) return NOT_FOUND;
    if (TERMINAL_STAGES.includes(row.stage)) return { ok: false, error: followUpClosed(row.stage) };
    // Only reachable if the claim changed in the instant between the UPDATE and this read, which no
    // test can time reliably, so coverage skips it.
    /* v8 ignore next */
    if (!row.live) return { ok: false, error: "The claim on this company just changed. Try again." };
    return { ok: false, error: followUpHeld(row.holderName, row.claimExpiresAt as Date, row.timeZone) };
  });
}

export type StageChangeResult = { changed: boolean; fromStage: Stage; toStage: Stage };

// Moves a company to a new stage and records the move in StageChange. The row is locked first,
// so two people moving the same company at the same moment are handled one after the other and
// the history's "from" stage is always right. A company someone else holds can only be moved by
// them or an owner. Moving to Committed or Declined also clears the claim: the pitch is over.
// `via` records whether the move was made in the app or by the person's AI assistant.
export function changeStage(actor: Membership, companyId: string, toStage: Stage, via: Via = "APP"): Promise<ActionResult<StageChangeResult>> {
  return withTenant(actor, async (tx) => {
    const row = await readClaim(tx, actor.workspaceId, companyId, { lock: true });
    if (!row || row.archived) return NOT_FOUND;

    const fromStage = row.stage;
    if (fromStage === toStage) return { ok: true, data: { changed: false, fromStage, toStage } };
    const blocked = blockedBy(row, actor);
    if (blocked) return { ok: false, error: blocked };

    const closesTheDeal = TERMINAL_STAGES.includes(toStage);
    await tx.company.update({
      where: { id_workspaceId: { id: companyId, workspaceId: actor.workspaceId } },
      data: { stage: toStage, ...(closesTheDeal ? { claimedById: null, claimExpiresAt: null } : {}) },
    });
    await tx.stageChange.create({
      data: { workspaceId: actor.workspaceId, companyId, changedById: actor.userId, fromStage, toStage, via },
    });
    return { ok: true, data: { changed: true, fromStage, toStage } };
  });
}

// "Which outreach got the reply?": once a company is in a reply stage (Replied, In conversation,
// Committed or Declined), a person marks the outreach that got the answer, and template stats count
// it. A no counts as a reply. Closing a company clears its claim and a closed company can't be
// claimed again, so any member can mark a Declined or Committed company. The outreach must be this
// company's, in this workspace. Same claim rule as a stage move. Marking only ever sets gotReply;
// marking the same one twice is fine.
export function markReply(actor: Membership, companyId: string, outreachId: string): Promise<ActionResult> {
  return withTenant(actor, async (tx) => {
    const row = await readClaim(tx, actor.workspaceId, companyId, { lock: true });
    if (!row || row.archived) return NOT_FOUND;
    if (!REPLY_STAGES.includes(row.stage)) return { ok: false, error: `This company is ${STAGE_LABELS[row.stage]}, so no outreach can be marked as the reply.` };
    const blocked = blockedBy(row, actor);
    if (blocked) return { ok: false, error: blocked };
    const { count } = await tx.outreach.updateMany({
      where: { id: outreachId, companyId, workspaceId: actor.workspaceId },
      data: { gotReply: true },
    });
    return count === 1 ? { ok: true, data: undefined } : { ok: false, error: "That outreach wasn't found on this company." };
  });
}

// "Not the reply": takes a reply mark off an outreach that was marked by mistake, so template stats
// stop counting it. Any stage, since a wrong mark is often noticed after the company has moved on.
// Same claim rule as marking. The outreach must be this company's, in this workspace. Unmarking an
// entry that isn't marked is fine and changes nothing.
export function unmarkReply(actor: Membership, companyId: string, outreachId: string): Promise<ActionResult> {
  return withTenant(actor, async (tx) => {
    const row = await readClaim(tx, actor.workspaceId, companyId, { lock: true });
    if (!row || row.archived) return NOT_FOUND;
    const blocked = blockedBy(row, actor);
    if (blocked) return { ok: false, error: blocked };
    const { count } = await tx.outreach.updateMany({
      where: { id: outreachId, companyId, workspaceId: actor.workspaceId },
      data: { gotReply: false },
    });
    return count === 1 ? { ok: true, data: undefined } : { ok: false, error: "That outreach wasn't found on this company." };
  });
}

// Called by lib/companies.ts inside its archive transaction, before archiving. Refuses if someone
// else holds a live claim (unless the actor is an owner); otherwise clears the claim, so a
// company never comes back from the archive still claimed. Returns an error message, or null.
export async function releaseForArchive(tx: Tx, actor: Membership, companyId: string): Promise<string | null> {
  const row = await readClaim(tx, actor.workspaceId, companyId, { lock: true });
  if (!row || row.archived) return NOT_FOUND.error;
  const blocked = blockedBy(row, actor);
  if (blocked) return blocked;
  if (row.claimedById !== null) {
    await tx.company.update({
      where: { id_workspaceId: { id: companyId, workspaceId: actor.workspaceId } },
      data: { claimedById: null, claimExpiresAt: null },
    });
  }
  return null;
}

// How many live claims each member holds (a claim that ran out is not counted), for list_members.
export async function liveClaimCounts(tenant: Tenant): Promise<Map<string, number>> {
  const now = await dbNow();
  const rows = await withTenant(tenant, (tx) =>
    tx.company.groupBy({
      by: ["claimedById"],
      where: { workspaceId: tenant.workspaceId, archivedAt: null, claimedById: { not: null }, claimExpiresAt: { gt: now } },
      _count: { _all: true },
    }),
  );
  return new Map(rows.map((r) => [r.claimedById as string, r._count._all]));
}

// How many companies are still in each member's name, including claims that ran out (their holder can
// renew those by logging), for list_members.
export async function namedClaimCounts(tenant: Tenant): Promise<Map<string, number>> {
  const rows = await withTenant(tenant, (tx) =>
    tx.company.groupBy({ by: ["claimedById"], where: { workspaceId: tenant.workspaceId, claimedById: { not: null } }, _count: { _all: true } }),
  );
  return new Map(rows.map((r) => [r.claimedById as string, r._count._all]));
}
