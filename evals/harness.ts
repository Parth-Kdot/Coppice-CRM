import { prisma, withTenant } from "@/lib/db";
import { resetAndSeed } from "../tests/helpers/seed";
import { isProviderFailure, newIds } from "./lib/report";
import type { CaseResult, CaseSpec, Harness, RunRow, SuiteOptions } from "./lib/types";

// The runner's database side. Loaded only after evals/run.ts has pointed DATABASE_URL at the
// coppice_eval database, so every write here lands there.

const OWNER = { userId: "ownerA", workspaceId: "a" };

// Every AiRun id in workspace "a" (the only workspace the suites call AI from).
const runIds = async () =>
  (await withTenant(OWNER, (tx) => tx.aiRun.findMany({ where: { workspaceId: "a" }, select: { id: true } }))).map((r) => r.id);

const runsById = (ids: string[]): Promise<RunRow[]> =>
  ids.length === 0
    ? Promise.resolve([])
    : withTenant(OWNER, (tx) =>
        tx.aiRun.findMany({
          where: { workspaceId: "a", id: { in: ids } },
          select: { id: true, feature: true, model: true, status: true, error: true, promptTokens: true, outputTokens: true, thinkingTokens: true, latencyMs: true },
        }),
      );

const sleep = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));

export const harness: Harness = {
  // The two test workspaces from tests/helpers/seed.ts, with AI on in workspace "a" and a limit
  // no suite can reach.
  async reset() {
    await resetAndSeed();
    await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: true, aiMonthlyLimit: 1000 } });
  },

  async runCases(options: SuiteOptions, cases: CaseSpec[], pacing = {}) {
    const chosen = options.caseId ? cases.filter((c) => c.id === options.caseId) : cases;
    const results: CaseResult[] = [];
    for (const [i, spec] of chosen.entries()) {
      if (pacing.groq && i > 0 && options.gapSeconds > 0) await sleep(options.gapSeconds);
      const before = await runIds();
      const outcome = await spec.run();
      const runs = await runsById(newIds(before, await runIds()));
      const failed = runs.find(isProviderFailure);
      results.push({
        id: spec.id,
        ...outcome,
        runs,
        answered: !failed && !outcome.noAnswer,
        noAnswer: failed ? `${failed.model} ${failed.error}` : outcome.noAnswer,
      });
    }
    return results;
  },

  pause: async (seconds: number) => {
    await sleep(seconds);
  },

  async close() {
    await prisma.$disconnect();
  },
};
