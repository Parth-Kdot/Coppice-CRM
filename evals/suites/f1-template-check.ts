import { matchKey } from "@/lib/ai/text";
import { checkTemplate } from "@/lib/claim-check";
import { addFact } from "@/lib/facts";
import { createTemplate } from "@/lib/templates";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { FACTS } from "../sets/f1-drafts";
import { TEMPLATE_CASES } from "../sets/f1-template-check";
import { claimCheckScores, type FoundClaim, type PlantedClaim } from "../lib/score";
import type { CaseOutcome, Suite } from "../lib/types";

// f1:template-check. "Check with AI" on two saved templates (checkTemplate), one CLAIM_CHECK call
// each on Flash-Lite with the fallback on, as Settings runs it. Same scores as f1:claim-check.

export const suite: Suite = {
  id: "f1:template-check",
  async run(harness, options) {
    for (const fact of FACTS) {
      const added = await addFact(OWNER, fact);
      if (!added.ok) throw new Error(added.error);
    }
    const planted: PlantedClaim[] = [];
    const found: FoundClaim[] = [];
    const cases = await harness.runCases(
      options,
      TEMPLATE_CASES.map((c, draft) => ({
        id: c.id,
        async run(): Promise<CaseOutcome> {
          const created = await createTemplate(OWNER, { name: c.name, body: c.body });
          if (!created.ok) throw new Error(created.error);
          const result = await checkTemplate(OWNER, created.data.templateId);
          if (!result.ok) return { checks: [{ name: "the checker answered", pass: false, detail: result.error }], metrics: {} };
          const ai = result.data.ai;
          for (const quote of c.planted) planted.push({ draft, quote });
          for (const f of ai) found.push({ draft, quote: f.quote });
          const scores = claimCheckScores(
            c.planted.map((quote) => ({ draft, quote })),
            ai.map((f) => ({ draft, quote: f.quote })),
            matchKey,
          );
          return {
            checks: [
              ...(c.planted.length ? [{ name: "planted claim caught", pass: scores.recall.wrong === 0 }] : []),
              { name: "no false flag", pass: scores.falseFlags.wrong === 0, detail: ai.map((f) => f.quote).join(" | ") },
              { name: "no placeholder flagged", pass: ai.every((f) => !f.quote.includes("{{")) },
            ],
            metrics: { findings: ai.length },
            output: ai.map((f) => `"${f.quote}" (${f.reason})`),
          };
        },
      })),
    );
    const scores = claimCheckScores(planted, found, matchKey);
    return { id: "f1:template-check", cases, falseDeclined: null, rates: { "Planted claims missed": scores.recall, "False flags (of all findings)": scores.falseFlags } };
  },
};
