import { askCopilot } from "@/lib/copilot";
import { withTenant } from "@/lib/db";
import type { CopilotIntent } from "@/lib/validation";
import { OFFICER, seedPipeline } from "../../tests/helpers/copilot";
import { COPILOT_CASES, type CopilotCase } from "../sets/f6-copilot";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f6:copilot. Eight questions as the officer, one Groq COPILOT call each, each in a new
// conversation. The stored CopilotTurn intent (already checked by lib/copilot/intent.ts) is
// compared with the label: view, stages, due, claim, industry, neverContacted, minutes and company.

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

function compare(c: CopilotCase, intent: CopilotIntent, ids: Record<string, string>): Check[] {
  const e = c.expect;
  const f = intent.filter;
  const checks: Check[] = [{ name: "view", pass: intent.view === e.view, detail: intent.view }];
  if (e.stages) checks.push({ name: "stages", pass: !!f && sameSet(f.stages, e.stages), detail: f?.stages.join(",") ?? "no filter" });
  if (e.due) checks.push({ name: "due", pass: f?.due === e.due, detail: f?.due ?? "no filter" });
  if (e.claim) checks.push({ name: "claim", pass: f?.claim === e.claim, detail: f?.claim ?? "no filter" });
  if (e.industry !== undefined) checks.push({ name: "industry", pass: (f?.industry ?? null)?.toLowerCase() === e.industry?.toLowerCase(), detail: f?.industry ?? "none" });
  if (e.neverContacted !== undefined) checks.push({ name: "neverContacted", pass: f?.neverContacted === e.neverContacted, detail: String(f?.neverContacted) });
  if (e.minutes !== undefined) checks.push({ name: "minutes", pass: intent.minutes === e.minutes, detail: String(intent.minutes) });
  if (e.company) checks.push({ name: "company", pass: intent.company?.id === ids[e.company], detail: intent.company?.name ?? "none" });
  return checks;
}

export const suite: Suite = {
  id: "f6:copilot",
  async run(harness, options) {
    const { id: ids } = await seedPipeline();
    const intents = new Map<string, CopilotIntent>();
    const cases = await harness.runCases(
      options,
      COPILOT_CASES.map((c) => ({
        id: c.id,
        async run(): Promise<CaseOutcome> {
          const result = await askCopilot(OFFICER, { threadId: null, question: c.question });
          if (!result.ok) return { checks: [{ name: "answered", pass: false, detail: result.error }], metrics: {} };
          const turn = await withTenant(OFFICER, (tx) => tx.copilotTurn.findFirst({ where: { id: result.data.turnId, workspaceId: "a" }, select: { intent: true } }));
          const intent = turn?.intent as CopilotIntent | undefined;
          if (!intent) return { checks: [{ name: "turn stored", pass: false }], metrics: {} };
          intents.set(c.id, intent);
          return { checks: compare(c, intent, ids), metrics: {}, output: [`${c.question} => ${JSON.stringify({ view: intent.view, filter: intent.filter, company: intent.company?.name, minutes: intent.minutes })}`] };
        },
      })),
      { groq: true },
    );
    // False-Declined: a question not about declined companies whose filter includes DECLINED.
    const judged = COPILOT_CASES.filter((c) => !c.declinedAsked && intents.has(c.id));
    const wrong = judged.filter((c) => intents.get(c.id)?.filter?.stages.includes("DECLINED")).length;
    return { id: "f6:copilot", cases, falseDeclined: judged.length ? { wrong, total: judged.length } : null, rates: {} };
  },
};
