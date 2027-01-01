import type { Prisma } from "@/generated/prisma/client";
import type { Stage } from "@/generated/prisma/enums";
import { dbNow, heldBy, notHeldByOthers, queueLists, type QueueListRow } from "@/lib/claims";
import { withTenant, type Tenant } from "@/lib/db";
import { TERMINAL_STAGES } from "@/lib/stages";
import { FRESH_PAGE } from "@/lib/limits";
import type { QueueFilters } from "@/lib/validation";

// The follow-up queue, the workspace's home screen. "Due" is every open company whose follow-up
// date has arrived, most overdue first; "Fresh leads" (never contacted) are companies nobody has
// written to yet and nobody else holds. "Now" is the database's clock (dbNow), the same one the
// claim SQL uses; the page passes the one its layout already read. A fixed, small number of
// queries per load, each one at a time inside withTenant (never Promise.all on one transaction).
//
//   getQueueHome()  the home screen: due companies in three groups, yours (held by you), up for
//                   grabs (free or the claim ran out) and held by others, plus counts.
//   getFreshLeads() one page of fresh leads, for the collapsed list at the bottom of the queue.
//   getQueue()      the flat due list with optional filters, for the MCP tool get_follow_up_queue.

export const QUEUE_SIZE = 50;
// Rows each group can load through "Show 50 more" (?upto=), and the most it ever renders.
export const QUEUE_STEP = 50;
export const QUEUE_CAP = 200;
// Held by others: read-only rows behind a disclosure, the first 50 only.
export const HELD_SHOWN = 50;
// Fresh leads load FRESH_PAGE at a time, up to 100, when the list is opened.
export { FRESH_PAGE };
export const FRESH_CAP = 100;
// A note is one muted line on the queue; nobody reads 2 KB of it there.
export const NOTE_CHARS = 200;

const ROW = {
  id: true,
  name: true,
  stage: true,
  nextFollowUpAt: true,
  // Read only, for the claim badge; liveness is decided against `now` by claimState().
  claimedById: true,
  claimExpiresAt: true,
  claimedBy: { select: { name: true } },
} as const;

// The latest outreach note, through the relation: one row per company, not every note.
const ROW_WITH_NOTE = {
  ...ROW,
  outreach: { where: { note: { not: null } }, orderBy: [{ sentAt: "desc" }, { id: "asc" }], take: 1, select: { note: true } },
} as const satisfies Prisma.CompanySelect;

type NoteRecord = Prisma.CompanyGetPayload<{ select: typeof ROW_WITH_NOTE }>;
export type QueueRow = Prisma.CompanyGetPayload<{ select: typeof ROW }> & { lastNote: string | null };

const trimNote = (note: string | null | undefined): string | null => {
  if (!note) return null;
  const text = note.trim();
  return text.length > NOTE_CHARS ? `${text.slice(0, NOTE_CHARS - 1).trimEnd()}…` : text;
};
const withNote = ({ outreach, ...row }: NoteRecord): QueueRow => ({ ...row, lastNote: trimNote(outreach[0]?.note) });

const DUE_ORDER: Prisma.CompanyOrderByWithRelationInput[] = [{ nextFollowUpAt: "asc" }, { name: "asc" }, { id: "asc" }];
const open = (workspaceId: string) => ({ workspaceId, archivedAt: null, stage: { notIn: TERMINAL_STAGES } });
// Claim rules stay in lib/claims.ts (only it writes a claim); these only combine its filters.
// Up for grabs: nobody holds it (never claimed, or anyone's claim ran out, yours included). User ids
// are never empty, so "not held by anyone but ''" is "not held by anyone".
const NOBODY = "";
const unclaimed = (now: Date): Prisma.CompanyWhereInput => notHeldByOthers(NOBODY, now);
const freshWhere = (tenant: Tenant, now: Date): Prisma.CompanyWhereInput => ({
  ...open(tenant.workspaceId),
  stage: "NOT_CONTACTED",
  nextFollowUpAt: null,
  ...notHeldByOthers(tenant.userId, now),
});

// The queue's own Fresh leads list: never contacted and nobody holds them at all. A lead you claim
// leaves it for the Yours section (yoursNotDueRows), so it is listed once.
const freeFreshWhere = (tenant: Tenant, now: Date): Prisma.CompanyWhereInput => ({
  ...open(tenant.workspaceId),
  stage: "NOT_CONTACTED",
  nextFollowUpAt: null,
  ...unclaimed(now),
});

// Open companies you hold whose follow-up is not due yet, or has no date.
const yoursNotDueWhere = (tenant: Tenant, now: Date): Prisma.CompanyWhereInput => ({
  ...open(tenant.workspaceId),
  ...heldBy(tenant.userId, now),
  OR: [{ nextFollowUpAt: null }, { nextFollowUpAt: { gt: now } }],
});

// Nobody holds it, its follow-up isn't due yet (or has no date), and someone should: it is Replied or In
// conversation, or it was written to only by people who have since left the workspace. Such a company
// would otherwise vanish from the queue until its date came round, so the home screen lists it under
// "Needs an owner".
const NEEDS_OWNER_STAGES: Stage[] = ["REPLIED", "IN_CONVERSATION"];
const needsOwnerWhere = (tenant: Tenant, now: Date): Prisma.CompanyWhereInput => ({
  AND: [
    open(tenant.workspaceId),
    { OR: [{ stage: { in: NEEDS_OWNER_STAGES } }, { stage: "CONTACTED", outreach: { some: {}, none: { sender: { memberships: { some: { workspaceId: tenant.workspaceId } } } } } }] },
    unclaimed(now),
    { OR: [{ nextFollowUpAt: null }, { nextFollowUpAt: { gt: now } }] },
  ],
});

// The same "Needs an owner" list for assistants (get_follow_up_queue), which have no home screen.
export async function getNeedsOwner(tenant: Tenant, now: Date, take: number): Promise<{ count: number; rows: NotDueRow[] }> {
  return withTenant(tenant, async (tx) => {
    const count = await tx.company.count({ where: needsOwnerWhere(tenant, now) });
    const rows =
      count > 0
        ? await tx.company.findMany({
            where: needsOwnerWhere(tenant, now),
            select: { id: true, name: true, stage: true, nextFollowUpAt: true },
            orderBy: [{ nextFollowUpAt: { sort: "asc", nulls: "last" } }, { name: "asc" }, { id: "asc" }],
            take,
          })
        : [];
    return { count, rows };
  });
}

export type QueueGroup = { rows: QueueRow[]; count: number };
// A company you hold that is not due yet, for the short list under Yours.
export type NotDueRow = { id: string; name: string; stage: Stage; nextFollowUpAt: Date | null };
// How many of them the Yours section lists before "See all on the board".
export const NOT_DUE_SHOWN = 5;
export type QueueHome = {
  // What the workspace's companies looked like when this was read (lib/claims.ts boardStamp).
  // Null when no company is open.
  stamp: string | null;
  now: Date;
  yours: QueueGroup;
  grabs: QueueGroup;
  heldByOthers: QueueGroup;
  // Never contacted and held by nobody (yours are under Yours); the rows load only when the list is opened.
  freshCount: number;
  // Companies you hold whose follow-up is not due yet (or has no date), so the home screen can say so.
  yoursNotDue: number;
  // The first of them: no date yet (the latest claim first, so a new one is easy to find), then the soonest date.
  yoursNotDueRows: NotDueRow[];
  // Companies nobody holds and someone should, not due yet (needsOwnerWhere), and the first of them.
  needsOwner: number;
  needsOwnerRows: NotDueRow[];
  // Open companies with a follow-up still to come (anyone's), and the soonest date, so an empty
  // queue can say when work comes back (after an import, say) instead of looking finished. Only
  // counted when nothing is due; zero otherwise.
  upcoming: { count: number; first: Date | null };
};

export const clampUpto = (upto: number | null | undefined): number =>
  Math.min(QUEUE_CAP, Math.max(QUEUE_STEP, Math.round((upto ?? QUEUE_STEP) / QUEUE_STEP) * QUEUE_STEP));

export async function getQueueHome(tenant: Tenant, options: { upto?: number | null; now?: Date } = {}): Promise<QueueHome> {
  const now = options.now ?? (await dbNow());
  const take = clampUpto(options.upto);
  // One query for every list and count (lib/claims.ts queueLists), so the home screen waits for the
  // database once instead of once per list.
  const all = await withTenant(tenant, (tx) => queueLists(tx, tenant, now, { due: take, held: HELD_SHOWN, short: NOT_DUE_SHOWN }));
  const list = (grp: QueueListRow["grp"]) => all.filter((r) => r.grp === grp);
  const count = (grp: QueueListRow["grp"]) => list(grp)[0]?.n ?? 0;
  const group = (grp: QueueListRow["grp"]): QueueGroup => ({
    count: count(grp),
    rows: list(grp).map(({ holderName, note, ...row }) => ({
      ...row,
      claimedBy: holderName === null ? null : { name: holderName },
      lastNote: trimNote(note),
    })),
  });
  const short = (grp: QueueListRow["grp"]): NotDueRow[] => list(grp).map(({ id, name, stage, nextFollowUpAt }) => ({ id, name, stage, nextFollowUpAt }));
  const [yours, grabs, heldByOthers] = [group("yours"), group("grabs"), group("held")];
  const nothingDue = yours.count + grabs.count + heldByOthers.count === 0;
  return {
    now,
    stamp: all[0]?.stamp ?? null,
    upcoming: { count: nothingDue ? (all[0]?.comingCount ?? 0) : 0, first: nothingDue ? (all[0]?.comingFirst ?? null) : null },
    yours,
    grabs,
    heldByOthers,
    freshCount: count("fresh"),
    yoursNotDue: count("later"),
    yoursNotDueRows: short("later"),
    needsOwner: count("needs"),
    needsOwnerRows: short("needs"),
  };
}

export type FreshLead = Prisma.CompanyGetPayload<{ select: typeof ROW & { industry: true; notes: true } }>;

// One page of fresh leads, newest first. `more` says whether another page exists below the cap.
// `free` leaves out the ones you hold too, as the queue's list does (they are under Yours there).
export async function getFreshLeads(
  tenant: Tenant,
  offset: number,
  now?: Date,
  options: { free?: boolean } = {},
): Promise<{ now: Date; rows: FreshLead[]; more: boolean }> {
  const at = now ?? (await dbNow());
  const skip = Math.max(0, Math.min(FRESH_CAP - FRESH_PAGE, Math.floor(offset)));
  const rows = await withTenant(tenant, (tx) =>
    tx.company.findMany({
      where: options.free ? freeFreshWhere(tenant, at) : freshWhere(tenant, at),
      select: { ...ROW, industry: true, notes: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip,
      take: FRESH_PAGE + 1,
    }),
  );
  const more = rows.length > FRESH_PAGE && skip + FRESH_PAGE < FRESH_CAP;
  return { now: at, rows: rows.slice(0, FRESH_PAGE), more };
}

// ----- The flat queue, for the MCP tool -----

export type Queue = {
  now: Date;
  due: QueueRow[];
  dueCount: number;
  never: QueueRow[] | null;
  neverCount: number;
  // Open companies you hold whose follow-up is not due yet (or has no date), as on the home screen.
  yoursNotDue: number;
};

// The most rows a caller can skip: a page far past the end of any real workspace is just empty.
export const QUEUE_MAX_OFFSET = 10_000;

// `offset` skips that many rows of each list (due, and never contacted), for a caller that pages
// through them. With no offset the behavior is the one the app and the tests have always had.
export async function getQueue(tenant: Tenant, filters: QueueFilters, at?: Date, offset = 0): Promise<Queue> {
  const now = at ?? (await dbNow());
  const skip = Math.min(QUEUE_MAX_OFFSET, Math.max(0, Math.floor(offset)));
  return withTenant(tenant, async (tx) => {
    const workspaceId = tenant.workspaceId;
    // "Only mine": companies I hold with a claim that hasn't expired.
    const mine = filters.mine ? heldBy(tenant.userId, now) : {};

    const dueWhere: Prisma.CompanyWhereInput = { ...open(workspaceId), ...mine, nextFollowUpAt: { lte: now } };
    // "All" is capped like every list: 200 rows at most.
    const dueLimit = filters.all === "due" ? QUEUE_CAP : QUEUE_SIZE;
    const due = await tx.company.findMany({ where: dueWhere, select: ROW_WITH_NOTE, orderBy: DUE_ORDER, skip, take: dueLimit });
    // A count is only asked for when the page came back full, or when it started past the first row.
    const dueCount = skip === 0 && due.length < dueLimit ? due.length : await tx.company.count({ where: dueWhere });

    // Fresh leads: never contacted, no follow-up yet, and not held by someone else.
    const neverWhere: Prisma.CompanyWhereInput = filters.mine
      ? { ...open(workspaceId), stage: "NOT_CONTACTED", nextFollowUpAt: null, ...mine }
      : freshWhere(tenant, now);
    const neverCount = await tx.company.count({ where: neverWhere });
    const never =
      filters.never && neverCount > 0
        ? await tx.company.findMany({
            where: neverWhere,
            select: ROW_WITH_NOTE,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip,
            take: filters.all === "never" ? QUEUE_CAP : QUEUE_SIZE,
          })
        : null;

    const yoursNotDue = await tx.company.count({ where: yoursNotDueWhere(tenant, now) });

    return { now, due: due.map(withNote), dueCount, never: never?.map(withNote) ?? null, neverCount, yoursNotDue };
  });
}
