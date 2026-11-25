import { planOf, formatCalls } from "./plan";
import type { CaseResult, Rate, RunRow, SuiteResult } from "./types";

// Turns AiRun rows and case results into the printed report. Pure.

// A failure on the provider's side: the case had no answer, which is not the model being wrong.
const PROVIDER_FAILURES = ["rate_limited", "timeout", "unavailable"];
export const isProviderFailure = (row: Pick<RunRow, "status" | "error">) => row.status === "FAILED" && PROVIDER_FAILURES.includes(row.error ?? "");

// A SUCCEEDED call that a fallback model answered (lib/ai/run.ts fallbackNote).
export const isFallback = (row: Pick<RunRow, "error">) => (row.error ?? "").startsWith("fallback after");

// The rows a case wrote: ids present after it minus ids present before it. Never by createdAt,
// which is set in Node and can differ from the database clock.
export function newIds(before: Iterable<string>, after: Iterable<string>): string[] {
  const seen = new Set(before);
  return [...after].filter((id) => !seen.has(id));
}

// The p-th percentile (0 to 100) of a list, nearest rank. Null for an empty list.
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

export type RunSummary = {
  calls: number;
  byModelStatus: { model: string; status: string; count: number }[];
  tokens: { prompt: number; output: number; thinking: number; missing: number };
  latency: { p50: number | null; max: number | null };
  fallbacks: number;
  providerFailures: number;
};

export function summariseRuns(rows: RunRow[]): RunSummary {
  const counts = new Map<string, { model: string; status: string; count: number }>();
  for (const row of rows) {
    const key = `${row.model}|${row.status}`;
    const entry = counts.get(key) ?? { model: row.model, status: row.status, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  const sum = (pick: (r: RunRow) => number | null) => rows.reduce((total, r) => total + (pick(r) ?? 0), 0);
  const latencies = rows.map((r) => r.latencyMs);
  return {
    calls: rows.length,
    byModelStatus: [...counts.values()].sort((a, b) => a.model.localeCompare(b.model) || a.status.localeCompare(b.status)),
    tokens: {
      prompt: sum((r) => r.promptTokens),
      output: sum((r) => r.outputTokens),
      thinking: sum((r) => r.thinkingTokens),
      // Rows with no token counts at all (a failed call, or a provider that sent none).
      missing: rows.filter((r) => r.promptTokens === null && r.outputTokens === null && r.thinkingTokens === null).length,
    },
    latency: { p50: percentile(latencies, 50), max: latencies.length ? Math.max(...latencies) : null },
    fallbacks: rows.filter(isFallback).length,
    providerFailures: rows.filter(isProviderFailure).length,
  };
}

export type Accuracy = { answered: number; cases: number; checks: number; passed: number; fullyPassed: number };

// Accuracy counts answered cases only: a provider failure is "no answer", never "wrong".
export function accuracy(cases: CaseResult[]): Accuracy {
  const answered = cases.filter((c) => c.answered);
  const checks = answered.flatMap((c) => c.checks);
  return {
    answered: answered.length,
    cases: cases.length,
    checks: checks.length,
    passed: checks.filter((c) => c.pass).length,
    fullyPassed: answered.filter((c) => c.checks.length > 0 && c.checks.every((k) => k.pass)).length,
  };
}

const pct = (n: number, d: number) => (d === 0 ? "n/a" : `${Math.round((n / d) * 1000) / 10}%`);
export const formatRate = (rate: Rate | null) => (rate ? `${rate.wrong} of ${rate.total} (${pct(rate.wrong, rate.total)})` : "n/a");

export const COST_LINE = "$0.00 (free tier)";

export function suiteLines(result: SuiteResult, options: { verbose?: boolean } = {}): string[] {
  const runs = result.cases.flatMap((c) => c.runs);
  const s = summariseRuns(runs);
  const a = accuracy(result.cases);
  const plan = planOf(result.id);
  const lines = [
    `== ${result.id}: ${plan.title}`,
    `Cases answered: ${a.answered} of ${a.cases}`,
    `Checks passed: ${a.passed} of ${a.checks} (${pct(a.passed, a.checks)})`,
    `Cases fully passed: ${a.fullyPassed} of ${a.answered}`,
    `False-Declined: ${formatRate(result.falseDeclined)}`,
  ];
  for (const [name, rate] of Object.entries(result.rates)) lines.push(`${name}: ${formatRate(rate)}`);
  lines.push(`Calls: ${s.calls} (planned main calls: ${formatCalls(plan.main)})`);
  for (const m of s.byModelStatus) lines.push(`  ${m.model} ${m.status}: ${m.count}`);
  lines.push(`Tokens: prompt ${s.tokens.prompt}, output ${s.tokens.output}, thinking ${s.tokens.thinking}${s.tokens.missing ? ` (${s.tokens.missing} calls sent no counts)` : ""}`);
  lines.push(`Latency: p50 ${s.latency.p50 ?? "n/a"} ms, max ${s.latency.max ?? "n/a"} ms`);
  lines.push(`Fallbacks: ${s.fallbacks}`);
  lines.push(`Cost: ${COST_LINE}`);
  for (const c of result.cases) {
    const metrics = Object.entries(c.metrics);
    if (metrics.length) lines.push(`  [${c.id}] ${metrics.map(([k, v]) => `${k} ${v}`).join(", ")}`);
    if (!c.answered) lines.push(`  [${c.id}] no answer: ${c.noAnswer ?? "provider failure"}`);
    for (const check of c.checks) if (c.answered && !check.pass) lines.push(`  FAIL [${c.id}] ${check.name}${check.detail ? `: ${check.detail}` : ""}`);
    if (options.verbose) for (const out of c.output ?? []) lines.push(`    ${out}`);
  }
  return lines;
}
