import { explainScorecard } from "@/lib/scorecard/explain";
import { OWNER, seedStatsFixture } from "../../tests/helpers/stats-fixture";
import { EXPLAIN_RUNS } from "../sets/f7";
import type { CaseOutcome, Suite } from "../lib/types";

// f7:explain. "Explain these numbers" on the stats fixture (tests/helpers/stats-fixture.ts), whose
// numbers were worked out by hand: Alumni angle is best and Cold intro worst. Each run is one
// SCORECARD_EXPLAIN call on Flash-Lite. The model writes words around fact keys and code checks the
// reply, so the metrics are what survived those checks.

async function explainOnce(): Promise<CaseOutcome> {
  const result = await explainScorecard(OWNER);
  if (!result.ok) return { checks: [{ name: "a reply passed the checks", pass: false, detail: result.error }], metrics: { accepted: 0 } };
  const narrative = result.data.narrative;
  const segments = narrative?.paragraphs.flat() ?? [];
  const chips = segments.filter((s) => s.kind === "fact");
  const keys = new Set(chips.map((c) => (c.kind === "fact" ? c.key : "")));
  const words = segments.map((s) => s.text).join("");
  return {
    checks: [
      { name: "a reply passed the checks", pass: narrative !== null },
      { name: "the verdict chip appears", pass: [...keys].some((k) => k === "verdict.best" || k === "verdict.worst") },
      { name: "names the best template", pass: /Alumni angle/.test(words) },
      { name: "at least three fact chips", pass: chips.length >= 3, detail: `${chips.length}` },
    ],
    metrics: { accepted: 1, sentencesDropped: narrative?.dropped ?? 0, factChips: chips.length },
    output: [words.slice(0, 600)],
  };
}

export const suite: Suite = {
  id: "f7:explain",
  async run(harness, options) {
    await seedStatsFixture();
    const cases = await harness.runCases(
      options,
      EXPLAIN_RUNS.map((id) => ({ id, run: explainOnce })),
    );
    return { id: "f7:explain", cases, falseDeclined: null, rates: {} };
  },
};
