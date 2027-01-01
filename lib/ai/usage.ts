import type { AiFeature, AiRunStatus } from "@/generated/prisma/enums";

// What the 30-day AI count is made of, in plain words. Pure, so it is easy to test; the grouped
// query that feeds it is aiBreakdown() in lib/ai/run.ts.

export type AiUsageRow = { feature: AiFeature; status: AiRunStatus; count: number };
export type AiUsagePart = { key: string; label: string; count: number };
// `total` is every call counted, the same number as the 30-day count. Only calls that reached the
// model are fed in (lib/ai/run.ts reachedModel), so `failed` is the ones whose answer was unusable.
export type AiBreakdown = { parts: AiUsagePart[]; failed: number; total: number };

// Display order. Smart import's three features are one line, and so are a research brief's two. A
// draft is "draft credits": one Draft click writes two drafts in one call and checks them in another
// (a claim check). Every AiFeature belongs to exactly one group (a test checks), and anything a
// future feature adds before it gets a group is still counted, as "other AI credits", so the parts
// always add up to the total.
const GROUPS: { key: string; one: string; many: string; features: AiFeature[] }[] = [
  { key: "draft", one: "draft credit", many: "draft credits", features: ["DRAFT"] },
  { key: "claim-check", one: "fact check", many: "fact checks", features: ["CLAIM_CHECK"] },
  { key: "smart-import", one: "Smart import credit", many: "Smart import credits", features: ["IMPORT_MAPPING", "IMPORT_LOOKALIKES", "IMPORT_ROWS"] },
  { key: "fact-sheet", one: "fact sheet read", many: "fact sheet reads", features: ["FACT_EXTRACTION"] },
  { key: "research", one: "research brief credit", many: "research brief credits", features: ["RESEARCH_READ", "RESEARCH_BRIEF"] },
  { key: "ask-coppice", one: "Ask Coppice credit", many: "Ask Coppice credits", features: ["COPILOT", "WEEKLY_BRIEF"] },
  { key: "template-stats", one: "Stats credit", many: "Stats credits", features: ["SCORECARD_EXPLAIN", "TEMPLATE_LAB"] },
  { key: "time-capsule", one: "Time Capsule credit", many: "Time Capsule credits", features: ["CAPSULE_CARDS", "ARCHIVE_ASK"] },
  { key: "prospect-scout", one: "Prospect Scout credit", many: "Prospect Scout credits", features: ["SCOUT_READ"] },
];
export const GROUPED_FEATURES: readonly AiFeature[] = GROUPS.flatMap((g) => g.features);

export function breakdownAiUsage(rows: AiUsageRow[]): AiBreakdown {
  const parts: AiUsagePart[] = [];
  for (const group of GROUPS) {
    const count = rows.filter((r) => group.features.includes(r.feature)).reduce((sum, r) => sum + r.count, 0);
    if (count > 0) parts.push({ key: group.key, label: `${count} ${count === 1 ? group.one : group.many}`, count });
  }
  const other = rows.filter((r) => !GROUPED_FEATURES.includes(r.feature)).reduce((sum, r) => sum + r.count, 0);
  if (other > 0) parts.push({ key: "other", label: `${other} other AI ${other === 1 ? "credit" : "credits"}`, count: other });
  const failed = rows.filter((r) => r.status === "FAILED").reduce((sum, r) => sum + r.count, 0);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return { parts, failed, total };
}

// "4 draft credits, 4 fact checks, 3 Smart import credits." Empty when nothing was used.
export function describeAiUsage(breakdown: AiBreakdown): string {
  if (breakdown.parts.length === 0) return "";
  return `${breakdown.parts.map((p) => p.label).join(", ")}.`;
}

export function describeAiFailures(failed: number): string {
  if (failed <= 0) return "";
  return failed === 1
    ? "1 of them came back with an answer Coppice couldn't use, which still counts."
    : `${failed} of them came back with answers Coppice couldn't use, which still count.`;
}

// Said under the breakdown whether or not anything failed.
export const NOT_COUNTED_NOTE = "Requests that never reached the AI (it was busy, timed out or couldn't be reached) don't use a credit. Neither do drafts Coppice threw out for breaking its rules.";
