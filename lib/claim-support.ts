import type { Stage } from "@/generated/prisma/enums";
import { yearWindow } from "@/lib/capsule/year";
import { datesIn, DAY_MS, formatYmd } from "@/lib/dates";
import { withTenant, type Tenant } from "@/lib/db";
import { parseStoredBrief, type StoredBrief } from "@/lib/research/brief";
import { DOOR_LABELS } from "@/lib/research/doors";
import { FLAG_LABELS, SECTION_HEADINGS } from "@/lib/research/sections";
import { boardYearOf, yearLabel } from "@/lib/smart-import/dates";
import { datesOf } from "@/lib/workspace-row";

// What the Claim Checker may use as proof besides the verified facts: the research brief items a
// person accepted ("Add to notes") for this company, and the company's own logged history (stage
// moves and replies marked on outreach). Only logged rows count, never free text: company notes,
// outreach notes and Smart import's stages are never read here.
//
// Server only. The rules in the browser get a plain copy of this (ruleSupport in
// lib/claim-rules.ts); the AI check gets the items' text and historyLines.

// One accepted brief item: its label ("Giving portal", "Campus ties", "Red flags: Eligibility
// rules"), the brief's own text and the page it cites. Doors and every brief section count, but
// only the entries an officer accepted.
export type SupportItem = { label: string; title: string; detail: string; deadline: string | null; quote: string; url: string };
// One board year (by its starting year) of this company's history. `committed` holds only moves to
// Committed that lasted (see LASTING_DAYS).
export type YearHistory = { start: number; outreach: number; replies: number; committed: Date[]; declined: Date[] };
export type ClaimSupport = {
  items: SupportItem[];
  years: YearHistory[];
  currentYear: number;
  // The newest outcome: a lasting move to Committed, or a move to Declined. A reply followed by a
  // decline is no proof of a good relationship.
  lastOutcome: "COMMITTED" | "DECLINED" | null;
  // The workspace's, for the months and years named from the dates above.
  timeZone: string;
};

export const NO_SUPPORT = (currentYear: number, timeZone: string): ClaimSupport => ({ items: [], years: [], currentYear, lastOutcome: null, timeZone });

// A move to Committed counts only if the company stayed Committed this long, or still is, so a
// mistaken click undone a minute later is never proof.
export const LASTING_DAYS = 7;
// At most this many accepted items reach the checker, newest brief first.
export const SUPPORT_ITEMS = 12;
const BRIEFS_READ = 10;
// How many board years historyLines writes, newest first.
export const HISTORY_YEARS = 6;

// A move into one of these from outside them is the company answering. Defined here on purpose
// rather than read from REPLY_STAGES (lib/stages.ts): that list decides template stats, this one
// decides proof of having been in touch.
const ANSWER_STAGES: Stage[] = ["REPLIED", "IN_CONVERSATION"];
const ANSWERED: Stage[] = ["REPLIED", "IN_CONVERSATION", "COMMITTED"];

type Move = { fromStage: Stage; toStage: Stage; changedAt: Date };
type Sent = { sentAt: Date; gotReply: boolean };

// The pure part: rows in, a summary per board year out. `moves` oldest first.
export function summarize(outreach: Sent[], moves: Move[], currentYear: number, timeZone: string): Omit<ClaimSupport, "items"> {
  const { dayString } = datesIn(timeZone);
  const years = new Map<number, YearHistory>();
  const yearOf = (d: Date) => {
    const start = boardYearOf(dayString(d));
    let year = years.get(start);
    if (!year) years.set(start, (year = { start, outreach: 0, replies: 0, committed: [], declined: [] }));
    return year;
  };
  // A reply is usually both a move to Replied and a mark on the outreach that got it, so a year's
  // replies are the larger of the two counts, never their sum.
  const marked = new Map<number, number>();
  const answered = new Map<number, number>();
  for (const o of outreach) {
    const year = yearOf(o.sentAt);
    year.outreach += 1;
    if (o.gotReply) marked.set(year.start, (marked.get(year.start) ?? 0) + 1);
  }
  let lastOutcome: ClaimSupport["lastOutcome"] = null;
  moves.forEach((move, i) => {
    if (ANSWER_STAGES.includes(move.toStage) && !ANSWERED.includes(move.fromStage)) {
      const start = yearOf(move.changedAt).start;
      answered.set(start, (answered.get(start) ?? 0) + 1);
    }
    if (move.toStage === "DECLINED") {
      yearOf(move.changedAt).declined.push(move.changedAt);
      lastOutcome = "DECLINED";
    }
    if (move.toStage === "COMMITTED") {
      const out = moves.slice(i + 1).find((later) => later.fromStage === "COMMITTED");
      if (!out || out.changedAt.getTime() - move.changedAt.getTime() >= LASTING_DAYS * DAY_MS) {
        yearOf(move.changedAt).committed.push(move.changedAt);
        lastOutcome = "COMMITTED";
      }
    }
  });
  for (const year of years.values()) year.replies = Math.max(marked.get(year.start) ?? 0, answered.get(year.start) ?? 0);
  return { years: [...years.values()].sort((a, b) => b.start - a.start), currentYear, lastOutcome, timeZone };
}

// The company's history as short lines for the AI check, written by code: per board year, newest
// first, the outreach and reply counts and the month of each move to Committed or Declined. Never
// names, notes, senders, channels, templates, or the stage the company is in now.
export function historyLines(s: Pick<ClaimSupport, "years" | "currentYear" | "timeZone">): string[] {
  const { dayString } = datesIn(s.timeZone);
  const month = (d: Date) => formatYmd(dayString(d), { month: "long", year: "numeric" });
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const lines = s.years
    .filter((y) => y.outreach > 0 || y.replies > 0 || y.committed.length > 0 || y.declined.length > 0)
    .slice(0, HISTORY_YEARS)
    .map((y) => {
      const label = y.start === s.currentYear ? `This board year (${yearLabel(y.start)})` : yearLabel(y.start);
      const replies = y.replies > 0 ? plural(y.replies, "reply", "replies") : y.start === s.currentYear ? "no reply yet" : "no reply";
      const moves = [
        ...y.committed.map((d) => ({ d, text: `moved to Committed in ${month(d)}` })),
        ...y.declined.map((d) => ({ d, text: `moved to Declined in ${month(d)}` })),
      ]
        .sort((a, b) => a.d.getTime() - b.d.getTime())
        .map((m) => m.text);
      return `${label}: ${plural(y.outreach, "outreach entry", "outreach entries")}, ${replies}${moves.length ? `; ${moves.join(", ")}` : ""}.`;
    });
  return lines.length ? lines : ["(nothing logged)"];
}

// Everything the Claim Checker may use for this company. One transaction of reads, each scoped to
// the workspace; never call this inside a transaction that also calls a model.
export async function claimSupport(tenant: Tenant, companyId: string, today: string): Promise<ClaimSupport> {
  const currentYear = boardYearOf(today);
  const dates = await datesOf(tenant.workspaceId);
  const where = { companyId, workspaceId: tenant.workspaceId };
  const { briefs, outreach, moves, facts } = await withTenant(tenant, async (tx) => {
    const briefs = await tx.companyBrief.findMany({
      where: { ...where, status: "READY", accepted: { isEmpty: false }, createdAt: { gte: yearWindow(currentYear - 1, dates).from } },
      // Never the pages' inboxes or stored text: only where each page ended up.
      select: { brief: true, accepted: true, pages: { where: { workspaceId: tenant.workspaceId }, select: { position: true, finalUrl: true } } },
      orderBy: { createdAt: "desc" },
      take: BRIEFS_READ,
    });
    const outreach = await tx.outreach.findMany({ where, select: { sentAt: true, gotReply: true }, orderBy: { sentAt: "asc" }, take: 2000 });
    const moves = await tx.stageChange.findMany({
      where: { ...where, OR: [{ toStage: { in: ["REPLIED", "IN_CONVERSATION", "COMMITTED", "DECLINED"] } }, { fromStage: "COMMITTED" }] },
      select: { fromStage: true, toStage: true, changedAt: true },
      orderBy: [{ changedAt: "asc" }, { id: "asc" }],
      take: 500,
    });
    // An accepted suggested ask counts only while the fact it copied is still verified with the
    // same text, the same "changed" rule the brief panel shows.
    const askFacts = briefs.flatMap((b) => {
      const ask = parseStoredBrief(b.brief)?.ask;
      return ask && b.accepted.includes(ask.id) ? [ask.factId] : [];
    });
    const facts = askFacts.length
      ? await tx.factSheetItem.findMany({ where: { id: { in: askFacts }, workspaceId: tenant.workspaceId, verifiedAt: { not: null } }, select: { id: true, text: true } })
      : [];
    return { briefs, outreach, moves, facts };
  });

  const verified = new Map(facts.map((f) => [f.id, f.text]));
  const items = briefs
    .flatMap((brief) => {
      const stored = parseStoredBrief(brief.brief);
      if (!stored) return [];
      const urls = new Map(brief.pages.map((p) => [p.position, p.finalUrl]));
      return sectionItems(stored).flatMap(({ id, page, item }) => {
        const url = urls.get(page);
        return url && brief.accepted.includes(id) ? [{ ...item, url }] : [];
      });
    })
    .filter((item) => item.factId === undefined || verified.get(item.factId) === item.title)
    .map((item): SupportItem => ({ label: item.label, title: item.title, detail: item.detail, deadline: item.deadline, quote: item.quote, url: item.url }))
    .slice(0, SUPPORT_ITEMS);
  return { items, ...summarize(outreach, moves, currentYear, dates.timeZone) };
}

type Entry = { id: string; page: number; item: Omit<SupportItem, "url"> & { factId?: string } };

// Every entry of a stored brief in the order the brief panel shows them: doors, campus ties, red
// flags, the hook, the suggested ask (whose title is the verified fact's text, as stored).
function sectionItems(b: StoredBrief): Entry[] {
  return [
    ...b.items.map((i) => ({ id: i.id, page: i.page, item: { label: DOOR_LABELS[i.door], title: i.title, detail: i.detail, deadline: i.deadline, quote: i.quote } })),
    ...b.ties.map((t) => ({ id: t.id, page: t.page, item: { label: SECTION_HEADINGS.ties, title: t.title, detail: t.detail, deadline: null, quote: t.quote } })),
    ...b.flags.map((f) => ({ id: f.id, page: f.page, item: { label: `${SECTION_HEADINGS.flags}: ${FLAG_LABELS[f.kind]}`, title: f.title, detail: "", deadline: null, quote: f.quote } })),
    ...(b.hook ? [{ id: b.hook.id, page: b.hook.page, item: { label: SECTION_HEADINGS.hook, title: b.hook.line, detail: "", deadline: null, quote: b.hook.quote } }] : []),
    ...(b.ask
      ? [{ id: b.ask.id, page: b.ask.page, item: { label: SECTION_HEADINGS.ask, title: b.ask.factText, detail: b.ask.reason, deadline: null, quote: b.ask.quote, factId: b.ask.factId } }]
      : []),
  ];
}
