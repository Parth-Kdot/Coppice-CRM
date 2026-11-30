import type { Provider } from "./types";

// How many model calls each suite makes, read by the dry run, the report and the README check
// (tests/evals.test.ts). Pure data: no app imports. The models follow ROUTES in lib/ai/client.ts,
// so a change there must change this file too.
//
// `main` is the calls a suite makes when every model answers first time. `fallback` is the most
// extra calls it can add when a main model is rate limited or slow and the route moves on to its
// fallback (and, for drafts, the last resort). Groq routes have no fallback.

export const MODELS = {
  flash: "gemini-3.6-flash",
  flash38: "gemini-3.8-flash",
  lite: "gemini-3.5-flash-lite",
  groq: "openai/gpt-oss-120b",
} as const;

export type Calls = Partial<Record<string, number>>;

export type PlanEntry = {
  id: string;
  title: string;
  // Each provider whose key the suite needs.
  providers: Provider[];
  cases: number;
  main: Calls;
  fallback: Calls;
};

const { flash, flash38, lite, groq } = MODELS;

export const PLAN: PlanEntry[] = [
  { id: "f1:facts", title: "Fact extraction from the sample packet", providers: ["gemini"], cases: 1, main: { [flash]: 1 }, fallback: { [flash38]: 1 } },
  {
    id: "f1:drafts",
    title: "Pitch Drafter, with the Claim Checker after each draft",
    providers: ["gemini"],
    cases: 3,
    // Each draft is one DRAFT call and one CLAIM_CHECK call (fallback off, as draftEmail does).
    main: { [flash]: 3, [lite]: 3 },
    // DRAFT falls back to 3.8 Flash, then to Flash-Lite as a last resort.
    fallback: { [flash38]: 3, [lite]: 3 },
  },
  { id: "f1:claim-check", title: "Claim Checker on 6 planted-claim drafts, 2 per call (fallback off)", providers: ["gemini"], cases: 3, main: { [lite]: 3 }, fallback: {} },
  { id: "f1:template-check", title: "Check with AI on 2 saved templates", providers: ["gemini"], cases: 2, main: { [lite]: 2 }, fallback: { [flash]: 2 } },
  { id: "f2:research", title: "Research briefs from approved pages, with ties, flags, hook and ask", providers: ["gemini"], cases: 2, main: { [flash]: 2, [lite]: 2 }, fallback: { [flash38]: 2, [flash]: 2 } },
  { id: "f2:scout", title: "Prospect Scout on a logo wall and a career fair list", providers: ["gemini"], cases: 1, main: { [lite]: 1 }, fallback: { [flash]: 1 } },
  {
    id: "f3:smart-import",
    title: "Smart import: columns, look-alikes and the row pass",
    providers: ["gemini", "groq"],
    cases: 3,
    main: { [lite]: 2, [groq]: 1 },
    fallback: { [flash]: 2 },
  },
  { id: "f6:copilot", title: "Ask Coppice intents", providers: ["groq"], cases: 8, main: { [groq]: 8 }, fallback: {} },
  { id: "f6:weekly-brief", title: "Monday brief for the fixture week", providers: ["groq"], cases: 1, main: { [groq]: 1 }, fallback: {} },
  { id: "f7:explain", title: "Explain these numbers", providers: ["gemini"], cases: 2, main: { [lite]: 2 }, fallback: { [flash]: 2 } },
  { id: "f7:lab", title: "Template Lab variants", providers: ["gemini"], cases: 1, main: { [flash]: 1 }, fallback: { [flash38]: 1 } },
  { id: "f8:cards", title: "Time Capsule relationship cards", providers: ["groq"], cases: 1, main: { [groq]: 2 }, fallback: {} },
  // Four questions; the one with no matching note makes no call.
  { id: "f8:archive", title: "Ask the Archive", providers: ["groq"], cases: 4, main: { [groq]: 3 }, fallback: {} },
];

export const SUITE_IDS = PLAN.map((p) => p.id);

export const planOf = (id: string): PlanEntry => {
  const entry = PLAN.find((p) => p.id === id);
  if (!entry) throw new Error(`No plan entry for ${id}`);
  return entry;
};

// Calls per model, added up over the given suites.
export function totals(entries: PlanEntry[], which: "main" | "fallback"): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const entry of entries) {
    for (const [model, n] of Object.entries(entry[which])) sum[model] = (sum[model] ?? 0) + (n ?? 0);
  }
  return sum;
}

// "gemini-3.6-flash 1, gemini-3.5-flash-lite 2", in a fixed model order.
export function formatCalls(calls: Calls): string {
  const order = Object.values(MODELS) as string[];
  const parts = Object.entries(calls)
    .filter(([, n]) => (n ?? 0) > 0)
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([model, n]) => `${model} ${n}`);
  return parts.length ? parts.join(", ") : "none";
}

// The dry run's listing: one block per suite, then the totals.
export function planLines(entries: PlanEntry[]): string[] {
  const lines: string[] = [];
  for (const e of entries) {
    lines.push(`${e.id.padEnd(18)} ${e.title} (${e.cases} ${e.cases === 1 ? "case" : "cases"})`);
    lines.push(`${"".padEnd(18)} main calls: ${formatCalls(e.main)}`);
    lines.push(`${"".padEnd(18)} most fallback calls: ${formatCalls(e.fallback)}`);
  }
  lines.push("");
  lines.push(`Total main calls: ${formatCalls(totals(entries, "main"))}`);
  lines.push(`Most fallback calls on top: ${formatCalls(totals(entries, "fallback"))}`);
  return lines;
}
