import { cache } from "react";
import type { Channel, Stage } from "@/generated/prisma/enums";
import { dbNow, heldBy } from "@/lib/claims";
import { LASTING_DAYS } from "@/lib/claim-support";
import { DAY_MS, datesIn } from "@/lib/dates";
import { withTenant, type Tenant } from "@/lib/db";
import { ANSWERED_STAGES, STAGES } from "@/lib/stages";
import { allOutreach } from "@/lib/stats";
import { datesOf } from "@/lib/workspace-row";
import { scorecard, tally, type OutreachRow, type TemplateInfo } from "@/lib/stats-math";
import { currentBoardYear, monthOf, yearWindow, type YearWindow } from "./year";

// "Your year in Coppice" (Part 1 of the Time Capsule): code only, no AI. loadYearData reads the
// workspace's outreach, stage moves, companies and templates in a few flat queries, like
// lib/stats.ts does (never one per company), and recap() does all the counting on those rows, so
// every rule is tested with hand-worked numbers (tests/capsule-recap.test.ts).
//
// Anything the stats page also shows comes from lib/stats-math.ts, not from a second copy of its
// rules: sends are counted with tally(), and the best template is the scorecard's activeVerdict,
// named only when the scorecard rates one. A test compares them with lib/stats.ts. Nothing here
// ranks people against each other: "you" is only the person looking.

export type RecapOutreach = {
  id: string;
  companyId: string;
  senderId: string;
  templateId: string | null;
  channel: Channel;
  sentAt: Date;
  gotReply: boolean;
  aiDrafted: boolean;
};
export type RecapStageChange = { companyId: string; changedById: string; toStage: Stage; changedAt: Date };

// The rows one board year is worked out from. `outreach` holds every entry up to the end of the
// year, not only the year's own, so a company's touch number counts its earlier years too; recap()
// picks the year's entries out by `window`.
export type YearData = {
  now: Date;
  window: YearWindow;
  outreach: RecapOutreach[];
  // This year's moves into Replied or Committed that were not undone, plus companies added this year already at
  // Committed (changedById "" since nobody moved them).
  changes: RecapStageChange[];
  companies: Map<string, string>;
  templates: TemplateInfo[];
  // Companies the person holds right now.
  held: number;
  // Live companies in Replied or In conversation right now: what the next board picks up.
  open?: number;
};

export const MOVES_READ: Stage[] = ["REPLIED", "COMMITTED"];

// The moves that stand. A move into Replied or Committed followed within LASTING_DAYS by one back to an
// earlier stage was a mistaken click undone ("Move back"), and the year doesn't count it. A later move
// back is a company starting over for the next board, which takes nothing away from this year.
type Move = { companyId: string; toStage: Stage; changedAt: Date };
export function standingMoves<T extends Move>(moves: readonly T[], back: readonly Move[]): T[] {
  const undoes = (b: Move, m: T) => {
    const gap = b.changedAt.getTime() - m.changedAt.getTime();
    return b.companyId === m.companyId && gap > 0 && gap < LASTING_DAYS * DAY_MS && STAGES.indexOf(b.toStage) < STAGES.indexOf(m.toStage);
  };
  return moves.filter((m) => !back.some((b) => undoes(b, m)));
}
// Conversations still going: the recap's last page counts them as what the next board picks up.
export const OPEN_STAGES: Stage[] = ["REPLIED", "IN_CONVERSATION"];

// Read once per request (React cache, keyed by plain values): the recap and the playbook on the
// Capsule page both work from it.
export const loadYearData = (tenant: Tenant, start: number): Promise<YearData> => readYear(tenant.userId, tenant.workspaceId, start);

const readYear = cache(async (userId: string, workspaceId: string, start: number): Promise<YearData> => {
  const tenant: Tenant = { userId, workspaceId };
  const now = await dbNow();
  const window = yearWindow(start, await datesOf(workspaceId));
  const inYear = { gte: window.from, lt: window.to };
  // Two transactions, so they run side by side.
  const [outreach, data] = await Promise.all([allOutreach(userId, workspaceId), withTenant(tenant, async (tx) => {
    const moves = await tx.stageChange.findMany({
      where: { workspaceId, toStage: { in: MOVES_READ }, changedAt: inYear },
      select: { companyId: true, changedById: true, toStage: true, changedAt: true },
    });
    const back = await tx.stageChange.findMany({
      where: { workspaceId, fromStage: { in: ANSWERED_STAGES }, toStage: { not: "DECLINED" }, changedAt: { gte: window.from, lt: new Date(window.to.getTime() + LASTING_DAYS * DAY_MS) } },
      select: { companyId: true, toStage: true, changedAt: true },
    });
    const changes = standingMoves(moves, back);
    // Companies added this year already at Committed (an import of a tracker that had the yes
    // written down) have no move to read, yet the board shows them as Committed. They count from the
    // day they were added, with nobody as the mover, so the team's total matches the board and no
    // officer is credited with a move they didn't make.
    const committedOnArrival = await tx.company.findMany({
      where: { workspaceId, archivedAt: null, stage: "COMMITTED", createdAt: inYear, stageChanges: { none: { toStage: "COMMITTED" } } },
      select: { id: true, createdAt: true },
    });
    const companies = await tx.company.findMany({
      where: {
        workspaceId,
        OR: [
          { outreach: { some: { sentAt: inYear } } },
          { stageChanges: { some: { toStage: { in: MOVES_READ }, changedAt: inYear } } },
          { id: { in: committedOnArrival.map((c) => c.id) } },
        ],
      },
      select: { id: true, name: true },
    });
    const templates = await tx.template.findMany({ where: { workspaceId }, select: { id: true, name: true, archivedAt: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
    const held = await tx.company.count({ where: { workspaceId, archivedAt: null, ...heldBy(tenant.userId, now) } });
    const open = await tx.company.count({ where: { workspaceId, archivedAt: null, stage: { in: OPEN_STAGES } } });
    const arrived = committedOnArrival.map((c) => ({ companyId: c.id, changedById: "", toStage: "COMMITTED" as Stage, changedAt: c.createdAt }));
    return { changes: [...changes, ...arrived], companies, templates, held, open };
  })]);
  return {
    now,
    window,
    outreach: outreach.filter((o) => o.sentAt < window.to).map(({ aiDraftId, ...o }) => ({ ...o, aiDrafted: aiDraftId !== null })),
    changes: data.changes,
    companies: new Map(data.companies.map((c) => [c.id, c.name])),
    templates: data.templates.map((t) => ({ id: t.id, name: t.name, archived: t.archivedAt !== null })),
    held: data.held,
    open: data.open,
  };
});

export type Recap = {
  year: { start: number; label: string };
  // Nothing was logged this year: the screen says there is nothing to look back on yet.
  empty: boolean;
  team: {
    companiesContacted: number;
    outreachLogged: number;
    // Every outreach marked as the one that got a reply (the stats page counts only sends old
    // enough to be rated, so its figure can be lower while sends are still maturing).
    repliesMarked: number;
    companiesCommitted: number;
    // The calendar month (1 to 12) with the most outreach; ties go to the earlier month in the
    // board year (July first).
    busiestMonth: { month: number; count: number } | null;
    longestThread: { companyId: string; name: string; count: number } | null;
    // The shortest time from an outreach to its company's move to Replied.
    fastestReply: { companyId: string; name: string; ms: number; outreachAt: string; repliedAt: string } | null;
    // Only when the scorecard rates a best template among the ones still in use; null reads "too early to tell".
    bestTemplate: { id: string; name: string; rate: number; replies: number; counted: number } | null;
  };
  you: { outreachLogged: number; repliesOnYours: number; committed: number; holding: number };
  // The extra detail the story pages draw: charts, short lists and shares, all counted from the same
  // rows as team and you.
  story: RecapStory;
};

export type RecapStory = {
  // Outreach per month in board order, July first (12 entries).
  months: { month: number; count: number }[];
  // Companies that replied over companies contacted, 0 to 1; null when nothing was logged.
  replyRate: number | null;
  // Companies that replied this year (see repliedCompanies).
  companiesReplied: number;
  // The three companies with the most outreach this year.
  topThreads: { companyId: string; name: string; count: number }[];
  // Companies that moved to Committed this year, by name (at most WINS_SHOWN), and how many in all.
  wins: { companyId: string; name: string }[];
  // Outreach by channel, largest first, only channels that were used.
  channels: { channel: Channel; count: number }[];
  // Outreach that started from an AI draft.
  aiDrafted: number;
  // How many people logged outreach this year (a count only, never a ranking).
  people: number;
  // The weekday (0 Sunday to 6 Saturday) with the most outreach; ties go to the earlier day from Monday.
  busiestWeekday: { day: number; count: number } | null;
  // The person's share of the team's outreach, 0 to 1; null when the team logged nothing.
  yourShare: number | null;
  // Live companies in Replied or In conversation right now.
  open: number;
};

export const WINS_SHOWN = 6;

// Months in board-year order: July is first.
const boardOrder = (month: number) => (month + 5) % 12;

// The name of a company in this year's data; a company that isn't there reads as "A company".
const nameOf = (data: YearData, companyId: string) => data.companies.get(companyId) ?? "A company";

export function recap(data: YearData, userId: string): Recap {
  const { from, to } = data.window;
  const rows = data.outreach.filter((o) => o.sentAt >= from && o.sentAt < to);
  const outreachRows: OutreachRow[] = rows.map((o) => ({ ...o, industry: null }));
  // The same arithmetic as the stats page: tally() counts sends, scorecard() rates templates.
  const card = scorecard({ now: data.now, rows: outreachRows, templates: data.templates, repliedCompanyIds: [] });
  const sent = tally(outreachRows, data.now).sent;

  const perCompany = new Map<string, number>();
  const perMonth = new Map<number, number>();
  for (const row of rows) {
    perCompany.set(row.companyId, (perCompany.get(row.companyId) ?? 0) + 1);
    const month = monthOf(row.sentAt, data.window.timeZone);
    perMonth.set(month, (perMonth.get(month) ?? 0) + 1);
  }
  const longest = [...perCompany.entries()].sort((a, b) => b[1] - a[1] || nameOf(data, a[0]).localeCompare(nameOf(data, b[0])) || a[0].localeCompare(b[0]))[0];
  const busiest = [...perMonth.entries()].sort((a, b) => b[1] - a[1] || boardOrder(a[0]) - boardOrder(b[0]))[0];

  const committed = data.changes.filter((c) => c.toStage === "COMMITTED");
  const byCompany = new Map<string, RecapOutreach[]>();
  for (const o of data.outreach) {
    const list = byCompany.get(o.companyId);
    if (list) list.push(o);
    else byCompany.set(o.companyId, [o]);
  }
  let fastest: Recap["team"]["fastestReply"] = null;
  const FASTEST_REPLY_FLOOR_MS = 60 * 60 * 1000;
  for (const change of data.changes.filter((c) => c.toStage === "REPLIED")) {
    const before = (byCompany.get(change.companyId) ?? []).filter((o) => o.sentAt <= change.changedAt);
    if (before.length === 0) continue;
    const latest = before.reduce((a, b) => (b.sentAt > a.sentAt ? b : a));
    const ms = change.changedAt.getTime() - latest.sentAt.getTime();
    // A gap under an hour is an email logged after the fact (or a test entry), not a reply time.
    if (ms < FASTEST_REPLY_FLOOR_MS) continue;
    if (fastest === null || ms < fastest.ms || (ms === fastest.ms && change.companyId < fastest.companyId)) {
      fastest = { companyId: change.companyId, name: nameOf(data, change.companyId), ms, outreachAt: latest.sentAt.toISOString(), repliedAt: change.changedAt.toISOString() };
    }
  }

  const story = storyOf(data, rows, committed, userId);
  const best = card.activeVerdict.best ? card.templates.find((t) => t.key === card.activeVerdict.best) : undefined;
  const mine = rows.filter((o) => o.senderId === userId);
  return {
    year: { start: data.window.start, label: data.window.label },
    empty: sent === 0,
    team: {
      companiesContacted: perCompany.size,
      outreachLogged: sent,
      repliesMarked: rows.filter((o) => o.gotReply).length,
      companiesCommitted: new Set(committed.map((c) => c.companyId)).size,
      busiestMonth: busiest ? { month: busiest[0], count: busiest[1] } : null,
      longestThread: longest ? { companyId: longest[0], name: nameOf(data, longest[0]), count: longest[1] } : null,
      fastestReply: fastest,
      bestTemplate: best && best.stat.rate !== null ? { id: best.key, name: best.name, rate: best.stat.rate, replies: best.stat.replies, counted: best.stat.counted } : null,
    },
    you: {
      outreachLogged: mine.length,
      repliesOnYours: mine.filter((o) => o.gotReply).length,
      committed: new Set(committed.filter((c) => c.changedById === userId).map((c) => c.companyId)).size,
      holding: data.held,
    },
    story,
  };
}

// The one meaning of "replied" in the hero, the recap and the playbook's reply figures: a company
// contacted this year replied when one of this year's outreach entries to it is marked as the one
// that got a reply, or when someone moved it to Replied this year. A company that only arrived at
// Committed (an imported tracker, with no reply ever logged) is not counted as a reply: nothing
// says it answered this board's outreach. "Companies this year" is the companies with outreach
// logged this year, so the reply rate is replied over contacted and never passes 100%.
export function repliedCompanies(rows: readonly RecapOutreach[], changes: readonly RecapStageChange[]): Set<string> {
  const contacted = new Set(rows.map((o) => o.companyId));
  const replied = new Set(rows.filter((o) => o.gotReply).map((o) => o.companyId));
  for (const c of changes) if (c.toStage === "REPLIED" && c.changedById !== "" && contacted.has(c.companyId)) replied.add(c.companyId);
  return replied;
}

// Monday first, so a tie between Sunday and Monday goes to Monday.
const weekOrder = (day: number) => (day + 6) % 7;
const weekdayOf = (date: Date, timeZone: string) => new Date(`${datesIn(timeZone).dayString(date)}T12:00:00Z`).getUTCDay();

function storyOf(data: YearData, rows: RecapOutreach[], committed: RecapStageChange[], userId: string): RecapStory {
  const perMonth = new Map<number, number>();
  const perCompany = new Map<string, number>();
  const perChannel = new Map<Channel, number>();
  const perDay = new Map<number, number>();
  for (const row of rows) {
    const month = monthOf(row.sentAt, data.window.timeZone);
    perMonth.set(month, (perMonth.get(month) ?? 0) + 1);
    perCompany.set(row.companyId, (perCompany.get(row.companyId) ?? 0) + 1);
    perChannel.set(row.channel, (perChannel.get(row.channel) ?? 0) + 1);
    const day = weekdayOf(row.sentAt, data.window.timeZone);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = ((i + 6) % 12) + 1;
    return { month, count: perMonth.get(month) ?? 0 };
  });
  const topThreads = [...perCompany.entries()]
    .sort((a, b) => b[1] - a[1] || nameOf(data, a[0]).localeCompare(nameOf(data, b[0])) || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([companyId, count]) => ({ companyId, name: nameOf(data, companyId), count }));
  // Each committed company once, in the order it said yes.
  const seen = new Set<string>();
  const wins: RecapStory["wins"] = [];
  for (const c of [...committed].sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime() || a.companyId.localeCompare(b.companyId))) {
    if (seen.has(c.companyId)) continue;
    seen.add(c.companyId);
    if (wins.length < WINS_SHOWN) wins.push({ companyId: c.companyId, name: nameOf(data, c.companyId) });
  }
  const channels = [...perChannel.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([channel, count]) => ({ channel, count }));
  const day = [...perDay.entries()].sort((a, b) => b[1] - a[1] || weekOrder(a[0]) - weekOrder(b[0]))[0];
  const replied = repliedCompanies(rows, data.changes);
  return {
    months,
    replyRate: perCompany.size > 0 ? replied.size / perCompany.size : null,
    companiesReplied: replied.size,
    topThreads,
    wins,
    channels,
    aiDrafted: rows.filter((o) => o.aiDrafted).length,
    people: new Set(rows.map((o) => o.senderId)).size,
    busiestWeekday: day ? { day: day[0], count: day[1] } : null,
    yourShare: rows.length > 0 ? rows.filter((o) => o.senderId === userId).length / rows.length : null,
    open: data.open ?? 0,
  };
}

// The recap for a board year (this one unless a year is given), for the person asking.
export async function loadRecap(tenant: Tenant, start?: number): Promise<Recap> {
  return recap(await loadYearData(tenant, start ?? (await currentBoardYear(tenant.workspaceId))), tenant.userId);
}
