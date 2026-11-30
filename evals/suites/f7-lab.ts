import { createTemplate } from "@/lib/templates";
import { addFact } from "@/lib/facts";
import { proposeVariants } from "@/lib/template-lab/propose";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { LAB_CASE } from "../sets/f7";
import type { CaseOutcome, Suite } from "../lib/types";

// f7:lab. The Template Lab proposes one-change variants of a template, and code checks each one
// (lib/template-lab/check.ts). One TEMPLATE_LAB call on 3.6 Flash. Metrics: variants kept, dropped
// by a check, and how many distinct kinds of change the kept ones make.

export const suite: Suite = {
  id: "f7:lab",
  async run(harness, options) {
    for (const fact of LAB_CASE.facts) {
      const added = await addFact(OWNER, fact);
      if (!added.ok) throw new Error(added.error);
    }
    const created = await createTemplate(OWNER, { name: LAB_CASE.name, body: LAB_CASE.body });
    if (!created.ok) throw new Error(created.error);
    const templateId = created.data.templateId;

    const cases = await harness.runCases(options, [
      {
        id: LAB_CASE.id,
        async run(): Promise<CaseOutcome> {
          const result = await proposeVariants(OWNER, templateId);
          if (!result.ok) return { checks: [{ name: "a variant passed the checks", pass: false, detail: result.error }], metrics: { kept: 0 } };
          const { variants, dropped } = result.data;
          const kinds = new Set(variants.map((v) => v.kind));
          return {
            checks: [
              { name: `at least ${LAB_CASE.minKept} variant kept`, pass: variants.length >= LAB_CASE.minKept, detail: `${variants.length}` },
              { name: "no variant was dropped by a check", pass: dropped === 0, detail: `${dropped} dropped` },
              { name: "kept variants differ from the template", pass: variants.every((v) => v.body.trim() !== LAB_CASE.body.trim()) },
            ],
            metrics: { kept: variants.length, dropped, kinds: kinds.size },
            output: variants.map((v) => `${v.kind}: ${v.summary}`),
          };
        },
      },
    ]);
    return { id: "f7:lab", cases, falseDeclined: null, rates: {} };
  },
};
