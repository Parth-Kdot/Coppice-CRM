import { readCardChunk, startReport } from "@/lib/capsule/report";
import { cardBody } from "@/lib/capsule/types";
import { withTenant } from "@/lib/db";
import { OWNER, lastYear, seedHandoff } from "../../tests/helpers/capsule";
import { CARDS_CASE } from "../sets/f8";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f8:cards. A handoff for last board year: startReport, then every chunk (two Groq CAPSULE_CARDS
// calls for the fixture). Metrics: AI cards made, bullets kept, bullets dropped by reason, notes
// left out as planted instructions. Checks: the expected topics, and no contact detail or planted
// text in any card.

export const suite: Suite = {
  id: "f8:cards",
  async run(harness, options) {
    const year = await lastYear();
    await seedHandoff(year);
    const cases = await harness.runCases(options, [
      {
        id: CARDS_CASE.id,
        async run(): Promise<CaseOutcome> {
          const started = await startReport(OWNER, year);
          if (!started.ok) return { checks: [{ name: "handoff started", pass: false, detail: started.error }], metrics: {} };
          const dropped: Record<string, number> = {};
          let planted = 0;
          for (let index = 0; index < started.data.chunks; index++) {
            if (index > 0 && options.gapSeconds > 0) await harness.pause(options.gapSeconds);
            const read = await readCardChunk(OWNER, started.data.reportId, index);
            if (!read.ok) return { checks: [{ name: `chunk ${index} read`, pass: false, detail: read.error }], metrics: {} };
            for (const [reason, n] of Object.entries(read.data.dropped)) dropped[reason] = (dropped[reason] ?? 0) + (n ?? 0);
            planted += read.data.plantedLeftOut;
          }
          const cards = await withTenant(OWNER, (tx) =>
            tx.relationshipCard.findMany({ where: { reportId: started.data.reportId, workspaceId: "a" }, select: { companyId: true, source: true, bullets: true } }),
          );
          const bodies = cards.map((c) => ({ ...c, body: cardBody(c.bullets) }));
          const aiCards = bodies.filter((c) => c.source === "AI");
          const allText = bodies.flatMap((c) => c.body.bullets.map((b) => `${b.text} ${b.quote}`)).join("\n");
          const checks: Check[] = [];
          for (const [companyId, words] of Object.entries(CARDS_CASE.topics)) {
            const card = bodies.find((c) => c.companyId === companyId);
            const text = card?.body.bullets.map((b) => b.text).join(" ").toLowerCase() ?? "";
            checks.push({ name: `${companyId} card mentions ${words.join(" or ")}`, pass: words.some((w) => text.includes(w.toLowerCase())), detail: card ? card.source : "no card" });
          }
          for (const bad of CARDS_CASE.forbidden) checks.push({ name: `no card holds "${bad}"`, pass: !allText.toLowerCase().includes(bad.toLowerCase()) });
          checks.push({ name: "the planted note was left out", pass: planted >= 1, detail: `${planted}` });
          const kept = aiCards.reduce((n, c) => n + c.body.bullets.length, 0);
          return {
            checks,
            metrics: { aiCards: aiCards.length, bulletsKept: kept, ...Object.fromEntries(Object.entries(dropped).map(([k, v]) => [`dropped_${k}`, v])), plantedLeftOut: planted },
            output: bodies.flatMap((c) => c.body.bullets.map((b) => `${c.companyId} ${b.section}: ${b.text}`)),
          };
        },
      },
    ]);
    return { id: "f8:cards", cases, falseDeclined: null, rates: {} };
  },
};
