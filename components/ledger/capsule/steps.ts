import type { CalendarRow, HandoffMember, OwnerView } from "@/lib/capsule";

// The handoff's six steps as plain data, and the two decisions about them the page makes on the
// server and the stepper makes in the browser (tested in tests/capsule-ui.test.ts).

export const STEPS = [
  { key: "leaving", label: "Who is leaving" },
  { key: "cards", label: "Relationship cards" },
  { key: "review", label: "Review" },
  { key: "playbook", label: "Playbook" },
  { key: "calendar", label: "Calendar" },
  { key: "publish", label: "Publish" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

// Which step to open on: the first with work left, or the last when the capsule is published.
export function firstStep(view: OwnerView | null): number {
  if (!view) return 0;
  if (view.report.status === "PUBLISHED") return 5;
  if (view.chunks.next !== null) return 1;
  if (view.counts.pending > 0 || view.counts.approved === 0) return 2;
  return 4;
}

// Calendar rows whose saved date is not on the company yet, among the ones that can take a date.
export const unappliedDates = (rows: readonly CalendarRow[]) => rows.filter((r) => !r.closed && r.date && r.date !== r.followUp).length;

// ----- Which steps are done -----

// What an owner did on a step that changes no record: opened it and moved on, or said there are no
// dates this year. Kept in this browser (./seen.ts).
export type Seen = "leaving" | "playbook" | "no-dates";

// Dates that are on their companies, which is what Apply does.
export const appliedDates = (rows: readonly CalendarRow[]) => rows.filter((r) => !r.closed && r.date && r.date === r.followUp).length;

export function doneSteps({
  view,
  members,
  calendar,
  seen,
}: {
  view: OwnerView | null;
  members: readonly Pick<HandoffMember, "departingAt" | "claims">[];
  calendar: readonly CalendarRow[];
  seen: ReadonlySet<Seen>;
}): Record<StepKey, boolean> {
  const published = view?.report.status === "PUBLISHED";
  const claimsLeft = members.some((m) => m.departingAt && m.claims > 0);
  return {
    leaving: !claimsLeft && (published || seen.has("leaving") || members.some((m) => m.departingAt)),
    cards: !!view && view.chunks.next === null,
    review: !!view && view.counts.pending === 0 && view.counts.approved > 0,
    playbook: published || seen.has("playbook"),
    calendar: unappliedDates(calendar) === 0 && appliedDates(calendar) > 0 ? true : seen.has("no-dates"),
    publish: published,
  };
}

// The step an address names (?step=cards), or null for none or one that doesn't exist.
export function stepFrom(param: string | null): number | null {
  const at = STEPS.findIndex((s) => s.key === param);
  return at < 0 ? null : at;
}
