import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "./lib/args";
import { evalDatabaseUrls, refuseAutomation, refuseDatabase, refuseMissingKeys } from "./lib/guard";
import { PLAN, planLines, planOf } from "./lib/plan";
import { suiteLines } from "./lib/report";
import type { Provider, SuiteResult } from "./lib/types";

// npm run eval: small labelled eval sets for the AI features, run by hand (evals/README.md).
//
// Only node modules, dotenv and ./lib are imported statically. App code (lib/db reads
// DATABASE_URL when it loads) and the suites are imported only after the eval database is set up
// and DATABASE_URL points at it.
//
// Exit codes: 2 for a refusal (CI, Vitest, a non-local database, a missing key, bad arguments),
// 1 for a crash, 0 otherwise. Low accuracy is not a crash.

const REFUSED = 2;

function refuse(message: string): never {
  console.error(message);
  process.exit(REFUSED);
}

async function main() {
  const automation = refuseAutomation(process.env);
  if (automation) refuse(automation);
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.ok) refuse(parsed.error);
  const { args } = parsed;

  if (args.suites.length === 0) {
    console.log("Eval suites (run one feature at a time, with --live to call the models):\n");
    for (const line of planLines(PLAN)) console.log(line);
    return;
  }
  const chosen = args.suites.map(planOf);
  if (!args.live) {
    console.log("Dry run: no model is called. Add --live to run these suites.\n");
    for (const line of planLines(chosen)) console.log(line);
    return;
  }

  const database = refuseDatabase(process.env);
  if (database) refuse(database);
  const providers = [...new Set(chosen.flatMap((p) => p.providers))] as Provider[];
  const keys = refuseMissingKeys(providers, process.env);
  if (keys) refuse(keys);

  const urls = evalDatabaseUrls(process.env);
  const { setupLocalDatabase } = await import("../scripts/local-db");
  await setupLocalDatabase(urls);
  process.env.DATABASE_URL = urls.appUrl;
  process.env.DIRECT_URL = urls.ownerUrl;
  // lib/auth.ts refuses to load without these (as in tests/setup.ts). Evals never sign anyone in.
  process.env.BETTER_AUTH_SECRET ??= "eval-secret-at-least-32-characters-long";
  process.env.GOOGLE_CLIENT_ID ??= "eval-google-client-id";
  process.env.GOOGLE_CLIENT_SECRET ??= "eval-google-client-secret";
  process.env.BETTER_AUTH_URL ??= "http://localhost:3000";

  const { harness } = await import("./harness");
  const { SUITES } = await import("./suites");
  const results: SuiteResult[] = [];
  try {
    for (const id of args.suites) {
      const suite = SUITES[id];
      if (!suite) throw new Error(`Suite ${id} is in the plan but has no file.`);
      console.log(`\nRunning ${id}...`);
      await harness.reset();
      const result = await suite.run(harness, { caseId: args.caseId, verbose: args.verbose, gapSeconds: args.gapSeconds });
      results.push(result);
      for (const line of suiteLines(result, { verbose: args.verbose })) console.log(line);
    }
  } finally {
    await harness.close();
  }

  if (args.json) {
    const path = resolve(args.json);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(results, null, 2)}\n`);
    console.log(`\nWrote ${path}`);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? (e.stack ?? e.message) : e);
  process.exit(1);
});
