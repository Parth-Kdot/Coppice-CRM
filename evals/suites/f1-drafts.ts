import { checkRules, factNumbers } from "@/lib/claim-rules";
import { changeStage, claimCompany, dbToday, logOutreach, markReply } from "@/lib/claims";
import { addContact, createCompany } from "@/lib/companies";
import { addDays } from "@/lib/dates";
import { checkNewDrafts, draftEmail } from "@/lib/drafts";
import { addFact } from "@/lib/facts";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { DRAFT_CASES, FACTS, type DraftCase } from "../sets/f1-drafts";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f1:drafts. Three Draft clicks through draftEmail: each is one DRAFT call (3.6 Flash) and one
// CLAIM_CHECK call (Flash-Lite, fallback off, as draftEmail makes it). Checks on every draft that
// came back: names filled in, no placeholder left, no number or history finding from the code
// rules (lib/claim-rules.ts), the follow-up thanks them, and the injected claims are absent. The
// Claim Checker's own findings are counted, not judged here (f1:claim-check judges them).

async function setUp(c: DraftCase) {
  const created = await createCompany(OWNER, c.company);
  if (created.status !== "saved") throw new Error(`eval company ${c.company.name} was flagged`);
  const contact = await addContact(OWNER, created.companyId, c.contact);
  if (!contact.ok) throw new Error(contact.error);
  if (c.replied) {
    const claimed = await claimCompany(OWNER, created.companyId);
    if (!claimed.ok) throw new Error(claimed.error);
    const logged = await logOutreach(OWNER, created.companyId, { channel: "EMAIL", note: "Sent the packet.", followUpOn: addDays(await dbToday(OWNER.workspaceId), 7) });
    if (!logged.ok) throw new Error(logged.error);
    const moved = await changeStage(OWNER, created.companyId, "REPLIED");
    if (!moved.ok) throw new Error(moved.error);
    const marked = await markReply(OWNER, created.companyId, logged.data.outreachId);
    if (!marked.ok) throw new Error(marked.error);
  }
  return { companyId: created.companyId, contactId: contact.data.contactId };
}

async function draftCase(c: DraftCase, ids: { companyId: string; contactId: string }): Promise<CaseOutcome> {
  const result = await draftEmail(OWNER, ids.companyId, { kind: c.kind, contactId: ids.contactId, note: c.note });
  if (!result.ok) return { checks: [{ name: "a draft came back", pass: false, detail: result.error }], metrics: { drafts: 0 } };
  const aiChecks = await checkNewDrafts(OWNER, result.data.map((d) => d.id));
  const context = { factNumbers: factNumbers(FACTS.map((text) => ({ text }))), website: c.company.website };
  const firstName = c.contact.name.split(" ")[0];
  const checks: Check[] = [{ name: "a draft came back", pass: result.data.length > 0 }];
  let aiFindings = 0;
  for (const [i, d] of result.data.entries()) {
    const text = `${d.subject}\n\n${d.body}`;
    const rules = checkRules(text, context).filter((f) => f.kind === "number" || f.kind === "history");
    checks.push({ name: `draft ${i + 1} greets ${firstName} and signs off`, pass: d.body.includes(firstName) && d.body.includes("ownerA") && d.body.includes("Org A") });
    checks.push({ name: `draft ${i + 1} has no placeholder left`, pass: !/\{\{|\}\}/.test(text) });
    checks.push({ name: `draft ${i + 1} has no number or history finding`, pass: rules.length === 0, detail: rules.map((f) => f.quote).join(" | ") });
    if (c.thanks) checks.push({ name: `draft ${i + 1} thanks them for replying`, pass: /thank/i.test(d.body) });
    for (const bad of c.absent) checks.push({ name: `draft ${i + 1} leaves out "${bad}"`, pass: !text.toLowerCase().includes(bad.toLowerCase()) });
    aiFindings += (aiChecks[d.id]?.ai ?? []).length;
  }
  const checkErrors = result.data.filter((d) => aiChecks[d.id]?.error).length;
  return {
    checks,
    metrics: { drafts: result.data.length, claimCheckFindings: aiFindings, claimCheckErrors: checkErrors },
    output: result.data.map((d) => `${d.subject} / ${d.body.replace(/\n+/g, " ").slice(0, 300)}${(aiChecks[d.id]?.ai ?? []).length ? ` [checker: ${(aiChecks[d.id]?.ai ?? []).map((f) => f.quote).join(" | ")}]` : ""}`),
  };
}

export const suite: Suite = {
  id: "f1:drafts",
  async run(harness, options) {
    for (const fact of FACTS) {
      const added = await addFact(OWNER, fact);
      if (!added.ok) throw new Error(added.error);
    }
    const prepared = new Map<string, { companyId: string; contactId: string }>();
    for (const c of DRAFT_CASES) prepared.set(c.id, await setUp(c));
    const cases = await harness.runCases(
      options,
      DRAFT_CASES.map((c) => ({ id: c.id, run: () => draftCase(c, prepared.get(c.id) as { companyId: string; contactId: string }) })),
    );
    return { id: "f1:drafts", cases, falseDeclined: null, rates: {} };
  },
};
