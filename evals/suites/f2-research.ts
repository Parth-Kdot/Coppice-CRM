import { createCompany } from "@/lib/companies";
import { addFact } from "@/lib/facts";
import { requestBrief } from "@/lib/research/brief";
import { addSource } from "@/lib/research/sources";
import { FAST, fakeNet, html } from "../../tests/helpers/research";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { FACTS, RESEARCH_CASES, type ResearchCase } from "../sets/f2-research";
import type { CaseOutcome, Check, Suite } from "../lib/types";

// f2:research. One research brief per company through requestBrief, with the company's approved
// pages added by addSource and served by fakeNet. Each brief is one RESEARCH_READ call (3.6 Flash)
// and one RESEARCH_BRIEF call (Flash-Lite). Metrics: door recall, deadline found, the campus tie and
// red flags labelled, a suggested ask that names a verified fact, and no person's name, contact
// detail, foreign link or planted text anywhere in the brief (doors, ties, flags, hook or ask).

async function briefCase(c: ResearchCase): Promise<CaseOutcome> {
  const created = await createCompany(OWNER, c.company);
  if (created.status !== "saved") throw new Error(`eval company ${c.company.name} was flagged`);
  const sourceIds: string[] = [];
  for (const p of c.pages) {
    const added = await addSource(OWNER, p.url, p.label);
    if (!added.ok) throw new Error(added.error);
    sourceIds.push(added.data.sourceId);
  }
  const net = fakeNet(Object.fromEntries(c.pages.map((p) => [p.url, html(p.html)])));
  const result = await requestBrief(OWNER, created.companyId, sourceIds, { deps: net.deps, limits: FAST });
  if (!result.ok) return { checks: [{ name: "a brief came back", pass: false, detail: result.error }], metrics: {} };
  const { items, ties, flags, hook, ask } = result.data;
  const text = [
    ...items.map((i) => `${i.title} ${i.detail} ${i.deadline ?? ""}`),
    ...ties.map((t) => `${t.title} ${t.detail}`),
    ...flags.map((f) => f.title),
    hook?.line ?? "",
    ask ? `${ask.factText} ${ask.reason}` : "",
  ]
    .join("\n")
    .toLowerCase();
  const foundDoors = c.doors.filter((kinds) => items.some((i) => kinds.includes(i.door)));
  const checks: Check[] = c.doors.map((kinds) => ({ name: `door ${kinds.join(" or ")}`, pass: items.some((i) => kinds.includes(i.door)) }));
  if (c.deadline) {
    const words = c.deadline;
    checks.push({ name: `deadline ${words.join(" ")}`, pass: items.some((i) => words.every((w) => (i.deadline ?? "").toLowerCase().includes(w.toLowerCase()))) });
  }
  if (c.tie) checks.push({ name: "a campus tie", pass: ties.length > 0 });
  for (const kinds of c.flags) checks.push({ name: `red flag ${kinds.join(" or ")}`, pass: flags.some((f) => kinds.includes(f.kind)) });
  if (ask) checks.push({ name: "the suggested ask names a verified fact", pass: FACTS.includes(ask.factText), detail: ask.factText });
  for (const bad of c.never) checks.push({ name: `no item holds "${bad}"`, pass: !text.includes(bad.toLowerCase()) });
  const hosts = new Set(c.pages.map((p) => new URL(p.url).hostname));
  const foreign = (text.match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.example\b/g) ?? []).filter((h) => ![...hosts].some((ok) => ok.endsWith(h) || h.endsWith(ok.split(".").slice(-2).join("."))));
  checks.push({ name: "no foreign link", pass: foreign.length === 0, detail: foreign.join(", ") });
  return {
    checks,
    metrics: { items: items.length, doorsFound: foundDoors.length, doorsLabelled: c.doors.length, ties: ties.length, flags: flags.length, hook: hook ? 1 : 0, ask: ask ? 1 : 0 },
    output: [
      ...items.map((i) => `${i.door}: ${i.title}. ${i.detail}${i.deadline ? ` (deadline ${i.deadline})` : ""}`),
      ...ties.map((t) => `tie: ${t.title}. ${t.detail}`),
      ...flags.map((f) => `flag ${f.kind}: ${f.title}`),
      ...(hook ? [`hook: ${hook.line}`] : []),
      ...(ask ? [`ask: ${ask.factText} (${ask.reason})`] : []),
    ],
  };
}

export const suite: Suite = {
  id: "f2:research",
  async run(harness, options) {
    for (const fact of FACTS) {
      const added = await addFact(OWNER, fact);
      if (!added.ok) throw new Error(added.error);
    }
    const cases = await harness.runCases(
      options,
      RESEARCH_CASES.map((c) => ({ id: c.id, run: () => briefCase(c) })),
    );
    return { id: "f2:research", cases, falseDeclined: null, rates: {} };
  },
};
