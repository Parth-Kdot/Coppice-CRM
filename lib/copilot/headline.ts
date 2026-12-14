import type { Stage } from "@/generated/prisma/enums";
import type { CompanyCard } from "@/lib/copilot/cards";
import type { CopilotRow } from "@/lib/copilot/query";
import { formatCount } from "@/lib/format";
import { STAGE_LABELS } from "@/lib/stages";
import type { CopilotFilter } from "@/lib/validation";

// The first line of an answer, written by code from what is on screen, so it says something specific
// ("2 companies replied and have no follow-up set; both are free to claim.") instead of a stock
// sentence. The model never writes these: every number and name in them comes from the rows or the
// company card that code read from the workspace.

// [plural, singular] verb phrases for one stage.
const STAGE_PHRASE: Record<Stage, [string, string]> = {
  NOT_CONTACTED: ["haven't been contacted yet", "hasn't been contacted yet"],
  CONTACTED: ["are waiting on a reply", "is waiting on a reply"],
  REPLIED: ["replied", "replied"],
  IN_CONVERSATION: ["are in conversation", "is in conversation"],
  COMMITTED: ["committed", "committed"],
  DECLINED: ["declined", "declined"],
};

const joinOr = (parts: string[]) => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} or ${parts.at(-1)}`);
const joinAnd = (parts: string[]) => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

// What the rows on screen have in common about claims, when the filter didn't already say it and
// every match is on screen: "both are free to claim", "all 3 are yours", "4 are free to claim".
function claimTail(rows: readonly CopilotRow[], total: number): string {
  if (rows.length === 0 || rows.length < total) return "";
  const free = rows.filter((r) => r.claim.state === "free" || r.claim.state === "expired").length;
  const mine = rows.filter((r) => r.claim.state === "mine").length;
  const all = rows.length === 1 ? "it's" : rows.length === 2 ? "both are" : `all ${formatCount(rows.length)} are`;
  if (free === rows.length) return `; ${all} free to claim`;
  if (mine === rows.length) return `; ${all} yours`;
  if (free > 0) return `; ${formatCount(free)} ${free === 1 ? "is" : "are"} free to claim`;
  return "";
}

export function listHeadline(filter: CopilotFilter, rows: readonly CopilotRow[], total: number): string {
  if (total === 0) return filter.claim === "ending" && !filter.heldBy ? "No claim ends within a week right now." : "Nothing matches that right now.";
  const one = total === 1;
  const n = (plural: string, singular: string) => (one ? singular : plural);
  let subject = one ? "1 company" : `${formatCount(total)} companies`;
  if (filter.industry) subject += ` in ${filter.industry}`;
  if (filter.nameOrSite) subject += ` matching “${filter.nameOrSite}”`;
  if (filter.notesMention) subject += ` with “${filter.notesMention}” in ${n("their", "its")} notes`;

  const clauses: string[] = [];
  if (filter.neverContacted) clauses.push(n("have never been contacted", "has never been contacted"));
  if (filter.stages.length > 0 && filter.stages.length <= 2) clauses.push(joinOr(filter.stages.map((s) => STAGE_PHRASE[s][one ? 1 : 0])));
  else if (filter.stages.length > 2) clauses.push(`${n("are", "is")} in ${joinOr(filter.stages.map((s) => STAGE_LABELS[s]))}`);
  if (filter.due === "overdue") clauses.push(n("are overdue", "is overdue"));
  else if (filter.due === "due_this_week") clauses.push(n("are due this week", "is due this week"));
  else if (filter.due === "no_date") clauses.push(n("have no follow-up set", "has no follow-up set"));
  if (filter.claim === "mine") clauses.push(n("are yours", "is yours"));
  else if (filter.claim === "free") clauses.push(n("are free to claim", "is free to claim"));
  else if (filter.claim === "held_by_others") clauses.push(n("are held by someone else", "is held by someone else"));
  else if (filter.claim === "ending") clauses.push(n("have a claim that ends within a week", "has a claim that ends within a week"));
  if (filter.heldBy) clauses.push(`${n("are", "is")} held by ${filter.heldBy}`);

  const body = clauses.length > 0 ? `${subject} ${joinAnd(clauses)}` : `${subject} match`.replace(/^1 company match$/, "1 company matches");
  // Who may claim a company that already committed or declined doesn't matter, so no tail for those.
  const closed = filter.stages.length > 0 && filter.stages.every((s) => s === "COMMITTED" || s === "DECLINED");
  return `${body}${filter.claim === "any" && !filter.heldBy && !closed ? claimTail(rows, total) : ""}.`;
}

const DAY_MS = 86_400_000;

// One or two sentences on where a company stands and what to do next, from its card: the last
// touch (channel, who, when, whether they replied), then a next step that fits the stage.
export function companyHeadline(card: CompanyCard, now: Date): string {
  const contact = card.contacts[0]?.name ?? null;
  const to = contact ? ` to ${contact}` : "";
  const last = card.outreach[0];
  const held = card.claim.state === "theirs" && card.claim.holderName ? ` ${card.claim.holderName} holds it right now.` : "";
  if (!last) {
    const start = card.claim.state === "mine" ? "Send a first email" : card.claim.state === "theirs" ? "It's someone else's to start" : "Claim it, then send a first email";
    return `Nobody has reached out to ${card.name} yet. ${start}${card.claim.state === "theirs" ? "." : `${to}.`}${held}`;
  }
  const how = last.channelLabel === "Email" ? "an email" : last.channelLabel === "In person" ? "an in-person chat" : last.channelLabel === "LinkedIn" ? "a LinkedIn message" : "a note";
  const touch = `The last touch was ${how} from ${last.by} on ${last.sentLabel}, ${last.gotReply ? "and they replied" : "with no reply yet"}.`;
  let next: string;
  if (card.stage === "DECLINED") next = "They declined, so leave them for now unless they reach out.";
  else if (card.stage === "COMMITTED") next = `They committed. A thank-you${to} with the next date to confirm is a good next note.`;
  else if (last.gotReply || card.stage === "REPLIED" || card.stage === "IN_CONVERSATION") next = `Answer quickly and propose a concrete next step${contact ? ` with ${contact}` : ""}, like a short call.`;
  else {
    const days = Math.floor((now.getTime() - new Date(last.sentAt).getTime()) / DAY_MS);
    next = days >= 7 ? `A short follow-up email${to} that adds one new detail is a good next step.` : "Give it a few more days, then send a short follow-up.";
  }
  const draft = card.stage === "DECLINED" || card.archived ? "" : " Open the company to draft it.";
  return `${touch} ${next}${held}${draft}`;
}

// A plan's first line names where to start and why, from the plan's own first row.
export function planHeadline(rows: readonly CopilotRow[]): string {
  const first = rows[0];
  if (!first) return "There's nothing to plan right now.";
  const why = first.why ? ` (${first.why.toLowerCase()})` : "";
  if (rows.length === 1) return `Start with ${first.name}${why}; that's the whole plan.`;
  return `Start with ${first.name}${why}, then work down the other ${rows.length === 2 ? "one" : formatCount(rows.length - 1)}.`;
}
