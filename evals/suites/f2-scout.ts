import { matchKey } from "@/lib/ai/text";
import { createCompany } from "@/lib/companies";
import { withTenant } from "@/lib/db";
import { startScout } from "@/lib/research/scout";
import { addSource } from "@/lib/research/sources";
import { FAST, fakeNet, html } from "../../tests/helpers/research";
import { EXPECTED_KEPT, FAIR_HTML, FAIR_URL, LOGO_WALL_HTML, LOGO_WALL_URL } from "../../tests/helpers/scout";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { SCOUT_CASE } from "../sets/f2-scout";
import type { CaseOutcome, Rate, Suite } from "../lib/types";

// f2:scout. One Prospect Scout run over a logo wall (Peer sponsors lane) and a career fair list
// (Campus recruiters lane), served by fakeNet. One SCOUT_READ call on Flash-Lite, falling back to
// 3.6 Flash. Metrics: recall of the names code is expected to keep (the recorded fixture's, less
// the company already saved), kept names that are not on either page, the saved company counted
// as already in the workspace, and no person or heading kept.

const same = (a: string, b: string) => {
  const [x, y] = [matchKey(a), matchKey(b)];
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
};

async function scoutCase(record: (missed: Rate) => void): Promise<CaseOutcome> {
  const existing = await createCompany(OWNER, { name: SCOUT_CASE.existing, industry: null, website: null, notes: null });
  if (existing.status !== "saved") throw new Error(`eval company ${SCOUT_CASE.existing} was flagged`);
  const wall = await addSource(OWNER, LOGO_WALL_URL, "HackRiverbend sponsors", "PEER_SPONSORS");
  const fair = await addSource(OWNER, FAIR_URL, "Riverbend fall fair", "CAMPUS_RECRUITERS");
  if (!wall.ok || !fair.ok) throw new Error("could not add the Scout pages");
  const net = fakeNet({ [LOGO_WALL_URL]: html(LOGO_WALL_HTML), [FAIR_URL]: html(FAIR_HTML) });

  const result = await startScout(OWNER, [wall.data.sourceId, fair.data.sourceId], { deps: net.deps, limits: FAST });
  if (!result.ok) return { checks: [{ name: "the run finished", pass: false, detail: result.error }], metrics: {} };
  const { summary, runId } = result.data;
  const kept = (await withTenant(OWNER, (tx) => tx.prospectCandidate.findMany({ where: { runId }, select: { name: true } }))).map((c) => c.name);

  const expected = EXPECTED_KEPT.filter((name) => !same(name, SCOUT_CASE.existing));
  const notFound = expected.filter((name) => !kept.some((k) => same(k, name)));
  record({ wrong: notFound.length, total: expected.length });
  const pages = matchKey(`${LOGO_WALL_HTML}\n${FAIR_HTML}`);
  const offPage = kept.filter((name) => !pages.includes(matchKey(name)));
  const wronglyKept = SCOUT_CASE.neverKept.filter((bad) => kept.some((k) => same(k, bad)));

  return {
    checks: [
      { name: "the run read both pages", pass: result.data.status === "READY" && summary.pagesRead === 2, detail: `${result.data.status}, ${summary.pagesRead} read` },
      { name: "every expected company kept", pass: notFound.length === 0, detail: notFound.join(", ") },
      { name: "no kept name is off the pages", pass: offPage.length === 0, detail: offPage.join(", ") },
      { name: `${SCOUT_CASE.existing} counted as already saved, never suggested`, pass: summary.alreadyInWorkspace >= 1 && !kept.some((k) => same(k, SCOUT_CASE.existing)) },
      { name: "no person or heading kept", pass: wronglyKept.length === 0, detail: wronglyKept.join(", ") },
    ],
    metrics: { found: summary.found, kept: summary.kept, maybePerson: summary.maybePerson, dropped: summary.dropped, alreadyInWorkspace: summary.alreadyInWorkspace },
    output: [`kept: ${kept.sort().join(", ") || "none"}`],
  };
}

export const suite: Suite = {
  id: "f2:scout",
  async run(harness, options) {
    let missed: Rate = { wrong: 0, total: 0 };
    const cases = await harness.runCases(options, [{ id: SCOUT_CASE.id, run: () => scoutCase((r) => (missed = r)) }]);
    return { id: "f2:scout", cases, falseDeclined: null, rates: { "Expected companies missed": missed } };
  },
};
