// Shapes shared by the eval runner, the suites and the report. Pure types: nothing here imports
// app code, so the runner can load it before the eval database is set up.

export type Provider = "gemini" | "groq";

// One AiRun row, as the report reads it (the columns lib/ai/run.ts writes).
export type RunRow = {
  id: string;
  feature: string;
  model: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  error: string | null;
  promptTokens: number | null;
  outputTokens: number | null;
  thinkingTokens: number | null;
  latencyMs: number;
};

// One labelled thing a case checks, such as "the follow-up thanks them".
export type Check = { name: string; pass: boolean; detail?: string };

export type CaseResult = {
  id: string;
  // False when a provider failure (rate_limited, timeout, unavailable) meant no answer came back.
  // Such a case is shown as "no answer" and left out of accuracy.
  answered: boolean;
  noAnswer?: string;
  checks: Check[];
  // Numbers the suite reports for this case (facts kept, sentences dropped, and so on).
  metrics: Record<string, number>;
  // What --verbose prints: the checked outputs, never the prompts.
  output?: string[];
  // The AiRun rows this case wrote, found by id difference.
  runs: RunRow[];
};

// A rate over a fixed denominator, such as false-Declined: wrong / total.
export type Rate = { wrong: number; total: number };

export type SuiteResult = {
  id: string;
  cases: CaseResult[];
  // Null when the suite has no Declined proposals to judge (shown as n/a).
  falseDeclined: Rate | null;
  // Extra suite-wide rates (false-Committed, recall, false flags), by name.
  rates: Record<string, Rate>;
};

// What a suite gets from the runner.
export type SuiteOptions = {
  caseId: string | null;
  verbose: boolean;
  // Seconds to wait between Groq calls.
  gapSeconds: number;
};

// What a case function returns; the harness adds the id, the AiRun rows and whether it answered.
export type CaseOutcome = Omit<CaseResult, "id" | "runs" | "answered" | "noAnswer"> & { noAnswer?: string };
export type CaseSpec = { id: string; run: () => Promise<CaseOutcome> };

// The runner's side of a suite (evals/harness.ts): a fresh eval database per suite, and per-case
// AiRun attribution.
export type Harness = {
  reset(): Promise<void>;
  // Runs the cases one at a time (only --case's when given), waiting `gapSeconds` between them
  // when `groq` is set. Never retries a case.
  runCases(options: SuiteOptions, cases: CaseSpec[], pacing?: { groq?: boolean }): Promise<CaseResult[]>;
  pause(seconds: number): Promise<void>;
  close(): Promise<void>;
};

export type Suite = { id: string; run(harness: Harness, options: SuiteOptions): Promise<SuiteResult> };
