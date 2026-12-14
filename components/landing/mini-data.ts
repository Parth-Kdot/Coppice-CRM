import type { Stage } from "@/generated/prisma/enums";
import { addDays, formatYmd } from "@/lib/dates";

// The made-up data behind the small queue on the landing page. It is its own little world: no
// database, no real company. Its dates are counted from today, on the server, so the example never
// looks stale: a 14-day claim made today runs to 14 days from now. The server formats them and
// hands the strings to the client, so the browser's clock never enters and nothing can mismatch.

export type MiniClaim = { kind: "free" } | { kind: "mine"; until: string } | { kind: "theirs"; who: string; until: string };

export type MiniRow = {
  id: string;
  name: string;
  stage: Stage;
  // Days past the follow-up date. Zero is due today, negative is still ahead.
  days: number;
  // The follow-up date as written when it is more than a week away.
  dueOn?: string;
  claim: MiniClaim;
  note: string;
};

export const MINI_NEVER = 12;
export const MINI_TOTAL = 42;

// A claim in the seed: how many days from today it runs out.
type SeedClaim = { kind: "free" } | { kind: "mine"; inDays: number } | { kind: "theirs"; who: string; inDays: number };
type SeedRow = Omit<MiniRow, "claim" | "dueOn"> & { claim: SeedClaim };

// Due soonest first, the way the queue sorts. Rows run from long overdue down to upcoming, and one
// company has not answered two emails. Claims run at most 14 days, the claim window. The third row
// is the visitor's own claim, so the hero window, which shows three rows whole, always includes it.
const SEED: SeedRow[] = [
  { id: "midland", name: "Midland Tool and Die", stage: "CONTACTED", days: 14, claim: { kind: "free" }, note: "Two emails, no reply yet." },
  { id: "harlan", name: "Harlan Credit Union", stage: "IN_CONVERSATION", days: 9, claim: { kind: "theirs", who: "Priya R.", inDays: 3 }, note: "Asked for a call next week." },
  { id: "dunmore", name: "Dunmore Engineering", stage: "REPLIED", days: 6, claim: { kind: "mine", inDays: 14 }, note: "Dana wants the deck before Friday." },
  { id: "lakeshore", name: "Lakeshore Printing", stage: "CONTACTED", days: 3, claim: { kind: "free" }, note: "Left a voicemail at the front desk." },
  { id: "calloway", name: "Calloway Foods", stage: "CONTACTED", days: 1, claim: { kind: "theirs", who: "Marcus W.", inDays: 9 }, note: "Intro sent on LinkedIn." },
  { id: "westgate", name: "Westgate Dental", stage: "CONTACTED", days: 0, claim: { kind: "free" }, note: "Office manager is back Monday." },
  { id: "tricounty", name: "Tri-County Electric", stage: "IN_CONVERSATION", days: -3, claim: { kind: "free" }, note: "Sent last year's sponsor list." },
  { id: "summit", name: "Summit Freight", stage: "CONTACTED", days: -9, claim: { kind: "free" }, note: "Waiting on their budget cycle." },
  { id: "brennan", name: "Brennan Insurance Group", stage: "CONTACTED", days: -12, claim: { kind: "free" }, note: "Emailed the regional office." },
  { id: "fairview", name: "Fairview Pharmacy", stage: "REPLIED", days: -16, claim: { kind: "theirs", who: "Sam L.", inDays: 13 }, note: "Owner will check with the franchise." },
  { id: "ostrander", name: "Ostrander Plastics", stage: "CONTACTED", days: -20, claim: { kind: "free" }, note: "Introduced through a Purdue alum." },
  { id: "delancey", name: "Delancey Bank", stage: "REPLIED", days: -24, claim: { kind: "free" }, note: "Branch manager asked for a one page summary." },
  { id: "hadley", name: "Hadley Welding Supply", stage: "CONTACTED", days: -28, claim: { kind: "free" }, note: "Called twice, left a message." },
  { id: "marlow", name: "Marlow Logistics", stage: "IN_CONVERSATION", days: -31, claim: { kind: "theirs", who: "Dev P.", inDays: 12 }, note: "Meeting set for after break." },
  { id: "quarry", name: "Quarry Street Bakery", stage: "CONTACTED", days: -35, claim: { kind: "free" }, note: "Owner prefers a phone call." },
];

// The example rows as of a calendar day ("2026-12-03", from dayString on the server): claim end
// dates and far-off follow-up dates written out ("Dec 17"), counted from that day.
export function miniRows(today: string): MiniRow[] {
  const on = (offset: number) => formatYmd(addDays(today, offset));
  return SEED.map(({ claim, ...row }) => ({
    ...row,
    // Only a follow-up more than a week away prints its date; nearer ones say "Due in 3 days".
    ...(row.days < -7 ? { dueOn: on(-row.days) } : {}),
    claim: claim.kind === "free" ? claim : claim.kind === "mine" ? { kind: "mine", until: on(claim.inDays) } : { kind: "theirs", who: claim.who, until: on(claim.inDays) },
  }));
}
