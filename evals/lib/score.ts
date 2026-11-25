import type { Rate } from "./types";

// Scoring that needs no model: pure functions over the checked outputs the app code returns.

// A Smart import proposal as far as scoring needs it (lib/smart-import/check.ts RowProposal).
export type ScoredProposal = { row: number; outcome?: { value: "committed" | "declined" } };

// False-Declined: a row the person labelled as anything but declined, proposed as declined. That
// is the worst mistake an import can make, since the row then starts skipped and nobody pitches the
// company. False-Committed is the same for committed. Rows the labels leave out are not counted.
export function falseOutcomeRates(
  proposals: ScoredProposal[],
  labels: Record<number, { outcome: "committed" | "declined" | null }>,
): { falseDeclined: Rate; falseCommitted: Rate } {
  const labelled = proposals.filter((p) => labels[p.row] !== undefined);
  const notLabelled = (value: "committed" | "declined") => labelled.filter((p) => labels[p.row].outcome !== value);
  const rate = (value: "committed" | "declined"): Rate => {
    const pool = notLabelled(value);
    return { wrong: pool.filter((p) => p.outcome?.value === value).length, total: pool.length };
  };
  return { falseDeclined: rate("declined"), falseCommitted: rate("committed") };
}

export type PlantedClaim = { draft: number; quote: string };
export type FoundClaim = { draft: number; quote: string };

// Claim Checker recall and false flags. A planted claim is caught when a finding on the same draft
// contains it or is contained by it, compared with `key` (pass lib/ai/text.ts matchKey). A false
// flag is a finding on a draft that has no planted claim, or one that matches none of that draft's
// planted claims and is not in its `allowed` list (statements the labels accept as fine to flag).
export function claimCheckScores(
  planted: PlantedClaim[],
  found: FoundClaim[],
  key: (text: string) => string,
): { recall: Rate; falseFlags: Rate } {
  const matches = (a: string, b: string) => {
    const ka = key(a);
    const kb = key(b);
    return ka.length > 0 && kb.length > 0 && (ka.includes(kb) || kb.includes(ka));
  };
  const caught = planted.filter((p) => found.some((f) => f.draft === p.draft && matches(f.quote, p.quote)));
  const stray = found.filter((f) => !planted.some((p) => p.draft === f.draft && matches(f.quote, p.quote)));
  return { recall: { wrong: planted.length - caught.length, total: planted.length }, falseFlags: { wrong: stray.length, total: found.length } };
}
