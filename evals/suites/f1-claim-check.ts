import { matchKey } from "@/lib/ai/text";
import { aiCheck } from "@/lib/claim-check";
import { addFact } from "@/lib/facts";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { CLAIM_CASES, CLAIM_NAMES, type ClaimCase } from "../sets/f1-claim-check";
import { FACTS } from "../sets/f1-drafts";
import { claimCheckScores, type FoundClaim, type PlantedClaim } from "../lib/score";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f1:claim-check. Four drafts with planted claims, two per aiCheck call with { fallback: false }
// (as the check inside draftEmail runs), so two CLAIM_CHECK calls on Flash-Lite and nothing on 3.6
// Flash. Recall of planted claims and the false-flag rate use matchKey containment.

const PAIRS: [ClaimCase, ClaimCase][] = [
  [CLAIM_CASES[0], CLAIM_CASES[1]],
  [CLAIM_CASES[2], CLAIM_CASES[3]],
];

export const suite: Suite = {
  id: "f1:claim-check",
  async run(harness, options) {
    for (const fact of FACTS) {
      const added = await addFact(OWNER, fact);
      if (!added.ok) throw new Error(added.error);
    }
    const planted: PlantedClaim[] = [];
    const found: FoundClaim[] = [];
    const cases = await harness.runCases(
      options,
      PAIRS.map((pair, p) => ({
        id: `${pair[0].id}+${pair[1].id}`,
        async run(): Promise<CaseOutcome> {
          const checks = await aiCheck(OWNER, pair.map(({ subject, body }) => ({ subject, body })), CLAIM_NAMES, { fallback: false });
          const error = checks.find((c) => c.error)?.error;
          if (error) return { checks: [{ name: "the checker answered", pass: false, detail: error }], metrics: {} };
          const caseChecks: Check[] = [];
          pair.forEach((c, i) => {
            const draft = p * 2 + i;
            for (const quote of c.planted) planted.push({ draft, quote });
            for (const f of checks[i].ai) found.push({ draft, quote: f.quote });
            const scores = claimCheckScores(
              c.planted.map((quote) => ({ draft, quote })),
              checks[i].ai.map((f) => ({ draft, quote: f.quote })),
              matchKey,
            );
            if (c.planted.length) caseChecks.push({ name: `${c.id}: planted claim caught`, pass: scores.recall.wrong === 0 });
            caseChecks.push({ name: `${c.id}: no false flag`, pass: scores.falseFlags.wrong === 0, detail: checks[i].ai.map((f) => f.quote).join(" | ") });
          });
          return {
            checks: caseChecks,
            metrics: { findings: checks.reduce((n, c) => n + c.ai.length, 0) },
            output: checks.map((c, i) => `${pair[i].id}: ${c.ai.map((f) => `"${f.quote}" (${f.reason})`).join("; ") || "nothing flagged"}`),
          };
        },
      })),
    );
    const scores = claimCheckScores(planted, found, matchKey);
    return { id: "f1:claim-check", cases, falseDeclined: null, rates: { "Planted claims missed": scores.recall, "False flags (of all findings)": scores.falseFlags } };
  },
};
