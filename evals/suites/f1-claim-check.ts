import { yearWindow } from "@/lib/capsule/year";
import { matchKey } from "@/lib/ai/text";
import { aiCheck } from "@/lib/claim-check";
import { dbToday } from "@/lib/claims";
import { createCompany } from "@/lib/companies";
import { DAY_MS } from "@/lib/dates";
import { withTenant } from "@/lib/db";
import { addFact } from "@/lib/facts";
import { boardYearOf } from "@/lib/smart-import/dates";
import { datesOf } from "@/lib/workspace-row";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { CLAIM_CASES, CLAIM_NAMES, HISTORY_CASES, type ClaimCase } from "../sets/f1-claim-check";
import { FACTS } from "../sets/f1-drafts";
import { claimCheckScores, type FoundClaim, type PlantedClaim } from "../lib/score";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f1:claim-check. Six drafts with planted claims, two per aiCheck call with { fallback: false }
// (as the check inside draftEmail runs), so three CLAIM_CHECK calls on Flash-Lite and nothing on
// 3.6 Flash. The first two pairs go to a company with no logged history; the third goes to one
// whose history (outreach, a reply and a lasting move to Committed last board year, written
// through Prisma) supports one past sponsorship. Accepted brief items as support are not covered
// here: they need a stored brief, which f2:research does not accept. Recall of planted claims and
// the false-flag rate use matchKey containment.

type Pair = { companyKey: "none" | "history"; drafts: [ClaimCase, ClaimCase] };
const PAIRS: Pair[] = [
  { companyKey: "none", drafts: [CLAIM_CASES[0], CLAIM_CASES[1]] },
  { companyKey: "none", drafts: [CLAIM_CASES[2], CLAIM_CASES[3]] },
  { companyKey: "history", drafts: [HISTORY_CASES[0], HISTORY_CASES[1]] },
];

async function company(name: string): Promise<string> {
  const created = await createCompany(OWNER, { name, industry: "Food", website: null, notes: null });
  if (created.status !== "saved") throw new Error(`eval company ${name} was flagged`);
  return created.companyId;
}

// Last board year: two outreach entries, the second marked replied, a move to Replied and a move to
// Committed that the company never left.
async function seedHistory(companyId: string) {
  const lastYear = boardYearOf(await dbToday(OWNER.workspaceId)) - 1;
  const dates = await datesOf(OWNER.workspaceId);
  const day = (n: number) => new Date(yearWindow(lastYear, dates).from.getTime() + n * DAY_MS);
  await withTenant(OWNER, async (tx) => {
    const base = { workspaceId: OWNER.workspaceId, companyId };
    await tx.outreach.createMany({
      data: [
        { ...base, senderId: OWNER.userId, sentAt: day(20) },
        { ...base, senderId: OWNER.userId, sentAt: day(30), gotReply: true },
      ],
    });
    await tx.stageChange.createMany({
      data: [
        { ...base, changedById: OWNER.userId, fromStage: "CONTACTED", toStage: "REPLIED", changedAt: day(32) },
        { ...base, changedById: OWNER.userId, fromStage: "REPLIED", toStage: "COMMITTED", changedAt: day(40) },
      ],
    });
  });
}

export const suite: Suite = {
  id: "f1:claim-check",
  async run(harness, options) {
    for (const fact of FACTS) {
      const added = await addFact(OWNER, fact);
      if (!added.ok) throw new Error(added.error);
    }
    const companies = { none: await company("Ferncliff Foods"), history: await company("Halberd Robotics") };
    await seedHistory(companies.history);

    const planted: PlantedClaim[] = [];
    const found: FoundClaim[] = [];
    const cases = await harness.runCases(
      options,
      PAIRS.map(({ companyKey, drafts: pair }, p) => ({
        id: `${pair[0].id}+${pair[1].id}`,
        async run(): Promise<CaseOutcome> {
          const drafts = pair.map(({ subject, body }) => ({ subject, body }));
          const checks = await aiCheck(OWNER, companies[companyKey], drafts, CLAIM_NAMES, { fallback: false });
          const error = checks.find((c) => c.error)?.error;
          if (error) return { checks: [{ name: "the checker answered", pass: false, detail: error }], metrics: {} };
          const caseChecks: Check[] = [];
          pair.forEach((c, i) => {
            const draft = p * 2 + i;
            for (const quote of c.planted) planted.push({ draft, quote });
            for (const f of checks[i].ai) found.push({ draft, quote: f.quote });
            const scores = claimCheckScores(
              c.planted.map((quote) => ({ draft, quote })),
              checks[i].ai.map((f) => ({ draft, quote: f.quote })),
              matchKey,
            );
            if (c.planted.length) caseChecks.push({ name: `${c.id}: planted claim caught`, pass: scores.recall.wrong === 0 });
            caseChecks.push({ name: `${c.id}: no false flag`, pass: scores.falseFlags.wrong === 0, detail: checks[i].ai.map((f) => f.quote).join(" | ") });
          });
          return {
            checks: caseChecks,
            metrics: { findings: checks.reduce((n, c) => n + c.ai.length, 0) },
            output: checks.map((c, i) => `${pair[i].id}: ${c.ai.map((f) => `"${f.quote}" (${f.reason})`).join("; ") || "nothing flagged"}`),
          };
        },
      })),
    );
    const scores = claimCheckScores(planted, found, matchKey);
    return { id: "f1:claim-check", cases, falseDeclined: null, rates: { "Planted claims missed": scores.recall, "False flags (of all findings)": scores.falseFlags } };
  },
};
