import { ensureWeeklyBrief, readWeeklyBrief } from "@/lib/weekly-brief";
import { seedWeeklyFixture, WEEKLY_OWNER } from "../../tests/helpers/weekly-brief";
import { WEEKLY_CASE } from "../sets/f6-weekly-brief";
import type { CaseOutcome, Suite } from "../lib/types";

// f6:weekly-brief. The Monday brief for the fixture week: ensureWeeklyBrief makes one WEEKLY_BRIEF
// call on Groq (no fallback) and stores what passes the checks, then readWeeklyBrief shows it.
// Metrics: paragraphs kept, segments the checks dropped, fact chips, and whether each chip the
// model used shows the fixture's own number.

async function weeklyCase(): Promise<CaseOutcome> {
  await seedWeeklyFixture();
  const outcome = await ensureWeeklyBrief(WEEKLY_OWNER);
  const view = await readWeeklyBrief(WEEKLY_OWNER);
  if (outcome !== "ready" || !view || view.state !== "ready") {
    return { checks: [{ name: "a brief was stored", pass: false, detail: `${outcome}, ${view?.state ?? "no card"}` }], metrics: {} };
  }
  const segments = view.paragraphs.flat();
  const chips = segments.flatMap((s) => (s.kind === "fact" ? [s] : []));
  const words = segments.flatMap((s) => (s.kind === "words" ? [s.text] : [])).join(" ");
  const wrongChips = chips.filter((c) => c.key in WEEKLY_CASE.chipValues && !new RegExp(`(^|\\D)${WEEKLY_CASE.chipValues[c.key]}(\\D|$)`).test(c.text));
  const leaked = WEEKLY_CASE.never.filter((bad) => words.toLowerCase().includes(bad.toLowerCase()));
  return {
    checks: [
      { name: "at least one paragraph kept", pass: view.paragraphs.length >= 1, detail: `${view.paragraphs.length}` },
      { name: `at least ${WEEKLY_CASE.minChips} fact chips`, pass: chips.length >= WEEKLY_CASE.minChips, detail: `${chips.length}` },
      { name: "every chip shows the fixture's number", pass: wrongChips.length === 0, detail: wrongChips.map((c) => `${c.key}=${c.text}`).join(", ") },
      { name: "no digit outside a chip", pass: !/\d/.test(words) },
      { name: "no name in the words", pass: leaked.length === 0, detail: leaked.join(", ") },
    ],
    metrics: { paragraphs: view.paragraphs.length, chips: chips.length, dropped: view.dropped },
    output: view.paragraphs.map((p) => p.map((s) => (s.kind === "fact" ? `[${s.text}]` : s.text)).join("")),
  };
}

export const suite: Suite = {
  id: "f6:weekly-brief",
  async run(harness, options) {
    const cases = await harness.runCases(options, [{ id: WEEKLY_CASE.id, run: weeklyCase }], { groq: true });
    return { id: "f6:weekly-brief", cases, falseDeclined: null, rates: {} };
  },
};
