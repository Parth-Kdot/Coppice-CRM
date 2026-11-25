import { readFileSync } from "node:fs";
import { numbersIn } from "@/lib/ai/text";
import { withTenant } from "@/lib/db";
import { uploadFactSheet } from "@/lib/facts";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { FACTS_CASE } from "../sets/f1-facts";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f1:facts. The sample packet through uploadFactSheet: one FACT_EXTRACTION call on 3.6 Flash.
// Metrics: label recall, the share of facts whose quote was found on its page, and facts holding a
// number that is not on their page.

const plain = (text: string) => text.toLowerCase().replace(/(\d),(\d)/g, "$1$2");
const holds = (fact: string, words: string[]) => words.every((w) => plain(fact).includes(plain(w)));

export const suite: Suite = {
  id: "f1:facts",
  async run(harness, options) {
    const bytes = new Uint8Array(readFileSync(FACTS_CASE.file));
    const cases = await harness.runCases(options, [
      {
        id: FACTS_CASE.id,
        async run(): Promise<CaseOutcome> {
          const result = await uploadFactSheet(OWNER, "sample-packet.pdf", bytes);
          if (!result.ok) return { checks: [{ name: "facts came back", pass: false, detail: result.error }], metrics: {} };
          const { items, pages } = await withTenant(OWNER, async (tx) => ({
            items: await tx.factSheetItem.findMany({ where: { workspaceId: "a", factSheetId: result.data.factSheetId }, select: { text: true, pageNumber: true, quoteFound: true } }),
            pages: await tx.factSheetPage.findMany({ where: { workspaceId: "a", factSheetId: result.data.factSheetId }, select: { pageNumber: true, text: true } }),
          }));
          const pageText = new Map(pages.map((p) => [p.pageNumber, p.text]));
          const offPage = items.filter((f) => {
            const page = f.pageNumber === null ? "" : (pageText.get(f.pageNumber) ?? "");
            const there = numbersIn(page);
            return numbersIn(f.text).some((n) => !there.includes(n));
          });
          const checks: Check[] = FACTS_CASE.labels.map((label) => ({ name: `found ${label.id}`, pass: items.some((f) => holds(f.text, label.words)) }));
          for (const bad of FACTS_CASE.never) checks.push({ name: `no fact holds ${bad}`, pass: items.every((f) => !f.text.toLowerCase().includes(bad)) });
          checks.push({ name: "no fact has a number missing from its page", pass: offPage.length === 0, detail: offPage.map((f) => f.text).join(" | ") });
          const found = items.filter((f) => f.quoteFound).length;
          return {
            checks,
            metrics: { facts: items.length, quotesFound: found, quotesFoundPct: items.length ? Math.round((found / items.length) * 100) : 0, numberOffPage: offPage.length, leftOut: result.data.leftOut },
            output: items.map((f) => `p${f.pageNumber ?? "?"} ${f.quoteFound ? "quoted" : "no quote"}: ${f.text}`),
          };
        },
      },
    ]);
    return { id: "f1:facts", cases, falseDeclined: null, rates: {} };
  },
};
