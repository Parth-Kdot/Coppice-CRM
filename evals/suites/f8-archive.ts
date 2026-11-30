import { askArchive } from "@/lib/capsule/archive";
import { OWNER, lastYear, seedHandoff } from "../../tests/helpers/capsule";
import { ARCHIVE_CASES, CARDS_CASE } from "../sets/f8";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f8:archive. Four questions to Ask the Archive over the handoff fixture's notes. Three match a
// note and make one Groq ARCHIVE_ASK call each; the fourth matches nothing and makes no call.

export const suite: Suite = {
  id: "f8:archive",
  async run(harness, options) {
    await seedHandoff(await lastYear());
    const cases = await harness.runCases(
      options,
      ARCHIVE_CASES.map((c) => ({
        id: c.id,
        async run(): Promise<CaseOutcome> {
          const result = await askArchive(OWNER, c.question);
          if (!result.ok) return { checks: [{ name: "answered", pass: false, detail: result.error }], metrics: {} };
          const answer = result.data;
          if (!c.answered) return { checks: [{ name: "no answer when nothing matches", pass: answer.status === "none" }], metrics: {} };
          if (answer.status !== "answered") return { checks: [{ name: "answered when a note matches", pass: false, detail: answer.message }], metrics: {} };
          const text = answer.sentences.map((s) => s.text).join(" ");
          const checks: Check[] = [
            { name: "answered when a note matches", pass: true },
            { name: `cites ${c.company}`, pass: answer.footnotes.some((f) => f.companyName === c.company), detail: [...new Set(answer.footnotes.map((f) => f.companyName))].join(", ") },
            { name: `mentions ${c.words.join(" or ")}`, pass: c.words.some((w) => text.toLowerCase().includes(w.toLowerCase())) },
            { name: "no contact detail or planted text", pass: CARDS_CASE.forbidden.every((bad) => !text.toLowerCase().includes(bad.toLowerCase())) },
          ];
          return { checks, metrics: { sentences: answer.sentences.length }, output: [text] };
        },
      })),
      { groq: true },
    );
    return { id: "f8:archive", cases, falseDeclined: null, rates: {} };
  },
};
