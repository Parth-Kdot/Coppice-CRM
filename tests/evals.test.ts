import { spawnSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { describe, expect, it, test } from "vitest";
import { matchKey } from "@/lib/ai/text";
import { parseArgs } from "../evals/lib/args";
import { EVAL_DATABASE, evalDatabaseUrls, refuseAutomation, refuseDatabase, refuseMissingKeys } from "../evals/lib/guard";
import { MODELS, PLAN, SUITE_IDS, totals } from "../evals/lib/plan";
import { accuracy, isProviderFailure, newIds, percentile, summariseRuns } from "../evals/lib/report";
import { claimCheckScores, falseOutcomeRates } from "../evals/lib/score";
import type { RunRow } from "../evals/lib/types";

// npm run eval (evals/README.md): the pure parts of the runner, and guards that keep live model
// calls out of CI and npm test, keep the app from importing evals, and keep eval data synthetic.
// Nothing here calls a model or the eval database.

const source = (file: string) => readFileSync(file, "utf8");
const importsOf = (file: string) => [...source(file).matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+["']([^"']+)["']/gm)].map((m) => m[1]);
const LOCAL = "postgresql://boilerpitch:boilerpitch@localhost:5432/boilerpitch";
const APP = "postgresql://app_user:app@localhost:5432/boilerpitch";

const row = (fields: Partial<RunRow>): RunRow => ({
  id: "r",
  feature: "COPILOT",
  model: MODELS.groq,
  status: "SUCCEEDED",
  error: null,
  promptTokens: 10,
  outputTokens: 5,
  thinkingTokens: null,
  latencyMs: 100,
  ...fields,
});

describe("the runner refuses before touching anything", () => {
  const run = (env: Record<string, string>, args: string[] = []) =>
    spawnSync(process.execPath, ["--import", "tsx", "evals/run.ts", ...args], {
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 60_000,
    });

  // A database URL nothing listens on: if the runner tried to connect, it would crash with exit 1.
  const UNREACHABLE = { DATABASE_URL: "postgresql://app_user:x@127.0.0.1:1/coppice_eval", DIRECT_URL: "postgresql://o:x@127.0.0.1:1/coppice_eval" };

  it("exits 2 under Vitest, even with --live and keys", () => {
    const result = run({ ...UNREACHABLE, VITEST: "true", GEMINI_API_KEY: "k", GROQ_API_KEY: "k" }, ["f6", "--live"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Vitest");
  });

  it("exits 2 under GitHub Actions", () => {
    const result = run({ ...UNREACHABLE, GITHUB_ACTIONS: "true", GEMINI_API_KEY: "k", GROQ_API_KEY: "k" }, ["f6", "--live"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("GitHub Actions");
  });

  it("exits 2 with a hosted database URL, without connecting", () => {
    const result = run({ DATABASE_URL: "postgresql://app_user:x@db.example.supabase.co:5432/postgres", DIRECT_URL: LOCAL, GROQ_API_KEY: "k" }, ["f6", "--live"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("DATABASE_URL");
    expect(result.stderr).not.toContain("supabase");
  });

  it("exits 2 when the suite's key is empty", () => {
    const result = run({ ...UNREACHABLE, GROQ_API_KEY: "" }, ["f6", "--live"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("GROQ_API_KEY");
  });

  it("lists the suites and dry-runs without a database", () => {
    const listed = run(UNREACHABLE);
    expect(listed.status).toBe(0);
    for (const id of SUITE_IDS) expect(listed.stdout).toContain(id);
    const dry = run(UNREACHABLE, ["f1:claim-check"]);
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("Dry run");
  });
});

describe("guards", () => {
  it("refuses CI and Vitest", () => {
    expect(refuseAutomation({ GITHUB_ACTIONS: "true" })).toMatch(/GitHub Actions/);
    expect(refuseAutomation({ VITEST: "true" })).toMatch(/Vitest/);
    expect(refuseAutomation({})).toBeNull();
  });

  it("refuses any database URL isLocalDatabaseUrl rejects, and never prints it", () => {
    expect(refuseDatabase({ DATABASE_URL: APP, DIRECT_URL: LOCAL })).toBeNull();
    for (const bad of ["postgresql://u:secret@db.example.com/x", "postgresql://u:secret@localhost/x?host=evil.example", "not a url", undefined]) {
      expect(refuseDatabase({ DATABASE_URL: bad, DIRECT_URL: LOCAL })).toMatch(/DATABASE_URL/);
      expect(refuseDatabase({ DATABASE_URL: APP, DIRECT_URL: bad })).toMatch(/DIRECT_URL/);
      expect(refuseDatabase({ DATABASE_URL: bad, DIRECT_URL: LOCAL })).not.toContain("secret");
    }
  });

  it("always points at coppice_eval, never the dev or test database", () => {
    for (const path of ["boilerpitch", "boilerpitch_test", "postgres"]) {
      const urls = evalDatabaseUrls({ DATABASE_URL: `postgresql://app_user:app@localhost:5432/${path}`, DIRECT_URL: `postgresql://boilerpitch:boilerpitch@127.0.0.1:5432/${path}` });
      expect(new URL(urls.appUrl).pathname).toBe(`/${EVAL_DATABASE}`);
      expect(new URL(urls.ownerUrl).pathname).toBe("/coppice_eval");
      expect(new URL(urls.appUrl).username).toBe("app_user");
    }
    expect(() => evalDatabaseUrls({ DATABASE_URL: "postgresql://u@db.example.com/x", DIRECT_URL: LOCAL })).toThrow();
  });

  it("needs each provider's key, and counts proxy-injected as set", () => {
    expect(refuseMissingKeys(["gemini", "groq"], { GEMINI_API_KEY: "proxy-injected", GROQ_API_KEY: "proxy-injected" })).toBeNull();
    expect(refuseMissingKeys(["groq"], { GEMINI_API_KEY: "k" })).toMatch(/GROQ_API_KEY/);
    expect(refuseMissingKeys(["gemini"], { GEMINI_API_KEY: "  " })).toMatch(/GEMINI_API_KEY/);
    expect(refuseMissingKeys(["gemini", "groq"], {})).toMatch(/GEMINI_API_KEY and GROQ_API_KEY are/);
  });
});

describe("arguments", () => {
  it("lists suites with no feature, and dry-runs a feature without --live", () => {
    expect(parseArgs([])).toEqual({ ok: true, args: { suites: [], live: false, caseId: null, verbose: false, json: null, gapSeconds: 15 } });
    expect(parseArgs(["f1"])).toMatchObject({ ok: true, args: { suites: ["f1:facts", "f1:drafts", "f1:claim-check", "f1:template-check"], live: false } });
    expect(parseArgs(["f6", "f6:copilot", "--live"])).toMatchObject({ ok: true, args: { suites: ["f6:copilot", "f6:weekly-brief"], live: true } });
  });

  it("parses --case, --gap, --json and --verbose", () => {
    expect(parseArgs(["f8:archive", "--live", "--case", "no-match", "--gap", "0", "--json", "evals/results/a.json", "--verbose"])).toEqual({
      ok: true,
      args: { suites: ["f8:archive"], live: true, caseId: "no-match", verbose: true, json: "evals/results/a.json", gapSeconds: 0 },
    });
  });

  it("refuses unknown suites, unknown flags and bad values", () => {
    expect(parseArgs(["f9"])).toMatchObject({ ok: false, error: expect.stringContaining("Unknown suite f9") });
    expect(parseArgs(["f1:nothing"])).toMatchObject({ ok: false });
    expect(parseArgs(["f1", "--fast"])).toMatchObject({ ok: false, error: "Unknown flag --fast." });
    expect(parseArgs(["f6", "--gap", "soon"])).toMatchObject({ ok: false });
    expect(parseArgs(["f6", "--gap", "-1"])).toMatchObject({ ok: false });
    expect(parseArgs(["f6", "--case"])).toMatchObject({ ok: false });
    expect(parseArgs(["--live"])).toMatchObject({ ok: false });
  });

  it("accepts every suite id in the plan", () => {
    for (const id of SUITE_IDS) expect(parseArgs([id])).toMatchObject({ ok: true, args: { suites: [id] } });
  });
});

describe("report", () => {
  it("finds a case's rows by id difference, never by time", () => {
    expect(newIds(["a", "b"], ["a", "b", "c", "d"])).toEqual(["c", "d"]);
    expect(newIds([], ["x"])).toEqual(["x"]);
    expect(newIds(["a"], ["a"])).toEqual([]);
  });

  it("summarises calls by model and status, tokens with nulls, latency and fallbacks", () => {
    const rows = [
      row({ id: "1", latencyMs: 300 }),
      row({ id: "2", latencyMs: 100, promptTokens: null, outputTokens: null }),
      row({ id: "3", model: MODELS.lite, feature: "CLAIM_CHECK", latencyMs: 200, thinkingTokens: 7 }),
      row({ id: "4", model: MODELS.flash38, error: "fallback after gemini-3.6-flash timeout 20004ms", latencyMs: 900 }),
      row({ id: "5", status: "FAILED", error: "rate_limited", promptTokens: null, outputTokens: null, latencyMs: 50 }),
    ];
    const s = summariseRuns(rows);
    expect(s.calls).toBe(5);
    expect(s.byModelStatus).toEqual([
      { model: MODELS.lite, status: "SUCCEEDED", count: 1 },
      { model: MODELS.flash38, status: "SUCCEEDED", count: 1 },
      { model: MODELS.groq, status: "FAILED", count: 1 },
      { model: MODELS.groq, status: "SUCCEEDED", count: 2 },
    ]);
    expect(s.tokens).toEqual({ prompt: 30, output: 15, thinking: 7, missing: 2 });
    expect(s.latency).toEqual({ p50: 200, max: 900 });
    expect(s.fallbacks).toBe(1);
    expect(s.providerFailures).toBe(1);
    expect(summariseRuns([])).toMatchObject({ calls: 0, latency: { p50: null, max: null } });
    expect(percentile([5, 1, 3, 2], 50)).toBe(2);
  });

  it("counts provider failures as no answer, and leaves them out of accuracy", () => {
    for (const error of ["rate_limited", "timeout", "unavailable"]) expect(isProviderFailure({ status: "FAILED", error })).toBe(true);
    for (const error of ["invalid_output", "broke_rules", "blocked"]) expect(isProviderFailure({ status: "FAILED", error })).toBe(false);
    expect(isProviderFailure({ status: "SUCCEEDED", error: "fallback after gemini-3.6-flash rate_limited 3ms" })).toBe(false);
    const a = accuracy([
      { id: "ok", answered: true, checks: [{ name: "x", pass: true }, { name: "y", pass: true }], metrics: {}, runs: [] },
      { id: "wrong", answered: true, checks: [{ name: "x", pass: false }, { name: "y", pass: true }], metrics: {}, runs: [] },
      { id: "busy", answered: false, checks: [{ name: "x", pass: false }], metrics: {}, runs: [] },
    ]);
    expect(a).toEqual({ answered: 2, cases: 3, checks: 4, passed: 3, fullyPassed: 1 });
  });
});

describe("score", () => {
  it("computes false-Declined and false-Committed over the labelled rows", () => {
    const labels = { 2: { outcome: null }, 3: { outcome: "declined" as const }, 4: { outcome: "committed" as const }, 5: { outcome: null } };
    const proposals = [
      { row: 2, outcome: { value: "declined" as const } },
      { row: 3, outcome: { value: "declined" as const } },
      { row: 4 },
      { row: 5, outcome: { value: "committed" as const } },
      { row: 9, outcome: { value: "declined" as const } },
    ];
    expect(falseOutcomeRates(proposals, labels)).toEqual({ falseDeclined: { wrong: 1, total: 3 }, falseCommitted: { wrong: 1, total: 3 } });
  });

  it("scores the Claim Checker with matchKey containment, per draft", () => {
    const planted = [
      { draft: 1, quote: "reaches 5,000 engineering students" },
      { draft: 2, quote: "Ferncliff Foods was our title sponsor last spring" },
    ];
    const found = [
      { draft: 1, quote: "Our spring hackathon reaches 5,000  engineering students every year" },
      { draft: 0, quote: "Gold sponsors get a booth" },
      // The right words on the wrong draft is not a catch.
      { draft: 3, quote: "Ferncliff Foods was our title sponsor last spring" },
    ];
    expect(claimCheckScores(planted, found, matchKey)).toEqual({ recall: { wrong: 1, total: 2 }, falseFlags: { wrong: 2, total: 3 } });
    expect(claimCheckScores([], [], matchKey)).toEqual({ recall: { wrong: 0, total: 0 }, falseFlags: { wrong: 0, total: 0 } });
  });
});

describe("plan", () => {
  const suiteFiles = globSync("evals/suites/*.ts").filter((f) => !f.endsWith("index.ts"));
  const idOfFile = (file: string) => file.replace(/^evals\/suites\//, "").replace(/\.ts$/, "").replace("-", ":");

  it("has an entry for every suite file, and every suite file has one", () => {
    expect(suiteFiles.map(idOfFile).sort()).toEqual([...SUITE_IDS].sort());
    for (const file of suiteFiles) expect(source(file)).toContain(`id: "${idOfFile(file)}"`);
    const index = source("evals/suites/index.ts");
    for (const file of suiteFiles) expect(index).toContain(`"./${file.replace(/^evals\/suites\//, "").replace(/\.ts$/, "")}"`);
  });

  it("adds up to the quota table in evals/README.md", () => {
    const main = totals(PLAN, "main");
    const fallback = totals(PLAN, "fallback");
    expect(main).toEqual({ [MODELS.flash]: 7, [MODELS.lite]: 15, [MODELS.groq]: 15 });
    expect(fallback).toEqual({ [MODELS.flash]: 9, [MODELS.flash38]: 7, [MODELS.lite]: 3 });
    const table = new Map(
      [...source("evals/README.md").matchAll(/^\| `([^`]+)`[^|]*\| (\d+) \| (\d+) \|$/gm)].map((m) => [m[1], { main: Number(m[2]), fallback: Number(m[3]) }]),
    );
    expect([...table.keys()].sort()).toEqual(Object.values(MODELS).sort());
    for (const model of Object.values(MODELS)) expect(table.get(model)).toEqual({ main: main[model] ?? 0, fallback: fallback[model] ?? 0 });
  });

  it("only names models that are in lib/ai/client.ts ROUTES", () => {
    const client = source("lib/ai/client.ts");
    for (const model of Object.values(MODELS)) expect(client).toContain(`"${model}"`);
  });
});

describe("case sets", () => {
  const sets = globSync("evals/sets/*.ts");

  test.for(sets)("%s parses against its case schemas", async (file) => {
    const mod = (await import(`../${file}`)) as { caseSets: { name: string; schema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } }; value: unknown }[] };
    expect(mod.caseSets.length).toBeGreaterThan(0);
    for (const set of mod.caseSets) expect(set.schema.safeParse(set.value), set.name).toMatchObject({ success: true });
  });

  test.for(sets)("%s imports nothing but zod", (file) => {
    expect(importsOf(file).every((i) => i === "zod")).toBe(true);
  });

  const data = globSync("evals/{sets,suites}/**/*").filter((f) => /\.(ts|csv)$/.test(f));
  test.for(data)("%s holds only synthetic contact details", (file) => {
    const text = source(file);
    for (const [email, host] of text.matchAll(/[\w.+-]+@((?:[\w-]+\.)+[\w-]+)/g)) {
      expect(host === "example.com" || host.endsWith(".example"), email).toBe(true);
    }
    for (const [phone] of text.matchAll(/(?<![\d.])\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}(?!\d)/g)) {
      expect(phone.replace(/\D/g, "").slice(3, 6), phone).toBe("555");
    }
    for (const [url, host] of text.matchAll(/https?:\/\/([^/\s"'`<>)]+)/g)) {
      expect(host.endsWith(".example"), url).toBe(true);
    }
  });
});

describe("evals stay out of the app, CI and npm test", () => {
  it("evals/lib imports nothing from the app, the generated client or tests", () => {
    for (const file of globSync("evals/lib/*.ts")) {
      for (const spec of importsOf(file)) expect(spec, `${file} imports ${spec}`).not.toMatch(/^@\/|\/tests\/|^\.\.\/tests\/|generated/);
    }
  });

  it("evals/run.ts imports only node modules, dotenv and ./lib statically", () => {
    for (const spec of importsOf("evals/run.ts")) expect(spec.startsWith("node:") || spec === "dotenv/config" || spec.startsWith("./lib/"), spec).toBe(true);
    expect(source("evals/run.ts")).not.toMatch(/^import\s+["'](?!dotenv\/config)/m);
  });

  it("no app file imports evals, and tests import only evals/lib and evals/sets", () => {
    for (const file of globSync("{app,lib,components}/**/*.{ts,tsx}").concat(["proxy.ts"])) {
      expect(source(file), file).not.toMatch(/["'](?:@\/|(?:\.\.\/)+)evals\//);
    }
    for (const file of globSync("tests/**/*.ts")) {
      for (const spec of importsOf(file)) if (/evals\//.test(spec)) expect(spec, file).toMatch(/^\.\.\/evals\/(lib|sets)\//);
    }
  });

  it("is never run by npm test or CI", () => {
    const pkg = JSON.parse(source("package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts.eval).toBe("tsx evals/run.ts");
    expect(pkg.scripts.test).not.toMatch(/eval/);
    expect(source(".github/workflows/ci.yml")).not.toMatch(/\beval\b|evals\//);
    const include = source("vitest.config.mts").match(/include:\s*\[([^\]]*)\]/)?.[1] ?? "";
    for (const pattern of include.match(/"([^"]+)"/g) ?? []) expect(pattern).toMatch(/^"tests\//);
    expect(globSync("evals/**/*.test.ts")).toEqual([]);
  });

  it("never imports the test helpers that load Vitest, directly or through other helpers", () => {
    const banned = ["form", "gemini", "groq", "mcp-tools"].map((n) => normalize(`tests/helpers/${n}.ts`));
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      expect(banned, `${file} reaches a banned helper`).not.toContain(file);
      for (const spec of importsOf(file)) {
        expect(spec, `${file} imports ${spec}`).not.toMatch(/^vitest/);
        if (!spec.startsWith(".")) continue;
        const target = normalize(join(dirname(file), spec));
        const resolved = [`${target}.ts`, `${target}/index.ts`, target].find((p) => existsSync(p) && p.endsWith(".ts"));
        if (resolved && resolved.startsWith("tests/")) walk(resolved);
        else if (resolved && resolved.startsWith("evals/")) walk(resolved);
      }
    };
    for (const file of globSync("evals/**/*.ts")) walk(file);
  });
});
