import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiGate, reserveAi } from "@/lib/ai/run";
import { checkMembership, type Membership } from "@/lib/authz";
import { askArchive } from "@/lib/capsule/archive";
import { readCardChunk, startReport } from "@/lib/capsule/report";
import { currentBoardYear } from "@/lib/capsule/year";
import { askCopilot } from "@/lib/copilot";
import { prisma, withTenant } from "@/lib/db";
import { createDemoWorkspace, DEMO_EMAIL_DOMAIN, DEMO_SLUG_PREFIX } from "@/lib/demo/create";
import { DEMO_AI_MESSAGE, SCRIPTED_MODEL } from "@/lib/demo/scripted-ai";
import { scriptedCopilot } from "@/lib/demo/scripts/copilot";
import { scriptedScorecard, scriptedWeeklyBrief } from "@/lib/demo/scripts/narrative";
import { draftEmail } from "@/lib/drafts";
import { requestBrief } from "@/lib/research/brief";
import { startScout } from "@/lib/research/scout";
import { explainScorecard, filterNarrative } from "@/lib/scorecard/explain";
import type { FactTable } from "@/lib/scorecard/facts";
import { proposeVariants } from "@/lib/template-lab/propose";
import { ensureWeeklyBrief, readWeeklyBrief } from "@/lib/weekly-brief";
import { calls, fakeGemini } from "./helpers/gemini";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// The try-it workspace answers every AI feature it can reach from a script built from the request
// (lib/demo/scripts), never from a model and never with DEMO_AI_MESSAGE. Each test below goes
// through the feature's real entry point, so the reply passes its schema and its own checks.

// Only this file's own copies are deleted: other test files make demo copies of their own.
const made: { userId: string; workspaceId: string }[] = [];
async function clearMine() {
  const ids = made.map((m) => m.workspaceId);
  const users = (await prisma.membership.findMany({ where: { workspaceId: { in: ids } }, select: { userId: true } })).map((m) => m.userId);
  await prisma.workspace.deleteMany({ where: { id: { in: ids }, slug: { startsWith: DEMO_SLUG_PREFIX } } });
  await prisma.user.deleteMany({ where: { id: { in: users }, email: { endsWith: DEMO_EMAIL_DOMAIN }, memberships: { none: {} } } });
  made.length = 0;
}

let owner: Membership;
const company = (name?: string) =>
  withTenant(owner, (tx) =>
    tx.company.findFirstOrThrow({
      where: { workspaceId: owner.workspaceId, ...(name ? { name } : {}) },
      select: { id: true, name: true, stage: true, contacts: { select: { id: true } } },
      orderBy: { name: "asc" },
    }),
  );

beforeEach(async () => {
  fakeGemini();
  const copy = await createDemoWorkspace();
  if (!copy) throw new Error("no copy");
  made.push(copy);
  owner = await checkMembership(copy.userId, copy.workspaceId);
});
afterEach(clearMine);

describe("scripted AI in the demo workspace", () => {
  it("lets every reachable feature through the gate", async () => {
    for (const feature of ["DRAFT", "CLAIM_CHECK", "COPILOT", "SCORECARD_EXPLAIN", "TEMPLATE_LAB", "CAPSULE_CARDS", "ARCHIVE_ASK", "WEEKLY_BRIEF", "RESEARCH_READ", "SCOUT_READ"] as const) {
      expect(await aiGate(owner, feature, { scripted: true })).toEqual({ ok: true, data: undefined });
    }
    // A feature with no script at all is still turned away, in friendly words.
    expect(await aiGate(owner, "IMPORT_ROWS")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
    expect(DEMO_AI_MESSAGE).not.toMatch(/no script/i);
    expect((await reserveAi(owner, "FACT_EXTRACTION")).ok).toBe(false);
  });

  it("explains the stats with the workspace's own numbers", async () => {
    const result = await explainScorecard(owner);
    expect(result).toMatchObject({ ok: true });
    if (!result.ok || !result.data.narrative) throw new Error(result.ok ? "no narrative" : result.error);
    const facts = result.data.narrative.paragraphs.flat().filter((s) => s.kind === "fact");
    expect(facts.length).toBeGreaterThanOrEqual(2);
    expect(result.data.narrative.model).toBe(SCRIPTED_MODEL);
    expect(calls).toHaveLength(0);
  });

  it("writes the Monday brief around this week's counts", async () => {
    expect(await ensureWeeklyBrief(owner)).toBe("ready");
    const view = await readWeeklyBrief(owner);
    expect(view?.state).toBe("ready");
    expect(view?.paragraphs.flat().filter((s) => s.kind === "fact").length).toBeGreaterThanOrEqual(2);
  });

  it("drafts first touches and follow-ups that name the company", async () => {
    const target = await company();
    const first = await draftEmail(owner, target.id, { kind: "FIRST_TOUCH", contactId: target.contacts[0]?.id ?? null, note: null });
    expect(first).toMatchObject({ ok: true });
    if (!first.ok) return;
    expect(first.data).toHaveLength(2);
    expect(first.data[0].body).toContain(target.name);
    expect(first.data[0].body).not.toContain("{{");
    const follow = await draftEmail(owner, target.id, { kind: "FOLLOW_UP", contactId: null, note: null });
    expect(follow.ok).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("proposes Template Lab variants that pass the Lab's checks", async () => {
    const templates = await withTenant(owner, (tx) => tx.template.findMany({ where: { workspaceId: owner.workspaceId }, select: { id: true } }));
    for (const t of templates) {
      const result = await proposeVariants(owner, t.id);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.variants.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("answers Ask Coppice questions with the right kind of answer", async () => {
    const asked = async (question: string) => {
      const result = await askCopilot(owner, { threadId: null, question });
      if (!result.ok) throw new Error(result.error);
      return result.data;
    };
    const replied = await asked("Who replied this month?");
    expect(replied.view).toBe("companies");
    expect(replied.filter?.stages).toEqual(expect.arrayContaining(["REPLIED"]));
    const overdue = await asked("Which companies are overdue?");
    expect(overdue.filter?.due).toBe("overdue");
    expect(overdue.total).toBeGreaterThan(0);
    const committed = await asked("How many committed?");
    expect(committed.filter?.stages).toEqual(["COMMITTED"]);
    expect((await asked("How do claims work?")).view).toBe("guide");
    expect((await asked("Plan my next 45 minutes")).view).toBe("plan");
    const someone = await company();
    const about = await asked(`Tell me about ${someone.name}`);
    expect(about.view).toBe("company");
    expect(about.company?.id).toBe(someone.id);
    expect(calls).toHaveLength(0);
  });

  it("maps plain questions to intents", () => {
    const input = { industries: ["Electric vehicles", "Software"], shown: [], guideIds: ["claims", "release", "drafts"] };
    expect(scriptedCopilot({ ...input, question: "show me my claims" }).filter?.claim).toBe("mine");
    expect(scriptedCopilot({ ...input, question: "software companies nobody has contacted" }).filter).toMatchObject({ industry: "Software", neverContacted: true });
    expect(scriptedCopilot({ ...input, question: "what's due this week" }).filter?.due).toBe("due_this_week");
    expect(scriptedCopilot({ ...input, question: "how do I release a company?" }).guideTopics).toContain("release");
    expect(scriptedCopilot({ ...input, question: "hello there" }).view).toBe("none");
  });

  it("builds Time Capsule cards from each company's notes", async () => {
    const start = await startReport(owner, await currentBoardYear());
    if (!start.ok) throw new Error(start.error);
    const chunk = await readCardChunk(owner, start.data.reportId, 0);
    if (!chunk.ok) throw new Error(chunk.error);
    expect(chunk.data.cards.some((c) => c.source === "AI" && c.bullets > 0)).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("answers Ask the Archive from the notes that match", async () => {
    const note = await withTenant(owner, (tx) =>
      tx.outreach.findFirstOrThrow({ where: { workspaceId: owner.workspaceId, note: { not: null } }, select: { note: true } }),
    );
    const word = (note.note ?? "").toLowerCase().match(/\p{L}{6,}/gu)?.[0] ?? "sponsor";
    const result = await askArchive(owner, `What did they say about ${word}?`);
    if (!result.ok) throw new Error(result.error);
    expect(result.data.status).toBe("answered");
  });

  it("writes research briefs and Scout runs from sample pages, without fetching", async () => {
    const target = await company();
    const [brief, scout] = await withTenant(owner, (tx) =>
      Promise.all([
        tx.researchSource.create({ data: { workspaceId: owner.workspaceId, url: "https://careers.example.org/community", label: "Community page", addedById: owner.userId }, select: { id: true } }),
        tx.researchSource.create({
          data: { workspaceId: owner.workspaceId, url: "https://club.example.org/sponsors", label: "Sponsors", addedById: owner.userId, scoutLane: "PEER_SPONSORS" },
          select: { id: true },
        }),
      ]),
    );
    const result = await requestBrief(owner, target.id, [brief.id]);
    if (!result.ok) throw new Error(result.error);
    expect(result.data.status).toBe("READY");
    expect(result.data.items.length).toBeGreaterThan(0);
    expect(result.data.items.some((i) => i.title.includes(target.name))).toBe(true);
    expect(result.data.flags.length + result.data.ties.length).toBeGreaterThan(0);

    const run = await startScout(owner, [scout.id]);
    if (!run.ok) throw new Error(run.error);
    expect(run.data.status).toBe("READY");
    expect(run.data.summary.kept).toBeGreaterThan(3);
    expect(calls).toHaveLength(0);
  });
});

describe("scripted narratives", () => {
  const table: FactTable = {
    names: { t1: "Fall 2025 pitch" },
    facts: [
      { key: "rule.minSends", value: 20, text: "20", what: "" },
      { key: "rule.maturityDays", value: 14, text: "14", what: "" },
      { key: "verdict.best", value: "too early to tell", text: "too early to tell", what: "" },
      { key: "verdict.rated", value: 0, text: "0", what: "" },
      { key: "t1.name", value: "Fall 2025 pitch", text: "Fall 2025 pitch", what: "" },
      { key: "t1.sent", value: 6, text: "6", what: "" },
      { key: "noTemplate.sent", value: 0, text: "0", what: "" },
      { key: "gaps.maturing", value: 3, text: "3", what: "" },
      { key: "gaps.repliedUnmarked", value: 0, text: "0", what: "" },
      { key: "gaps.noTemplate", value: 0, text: "0", what: "" },
    ],
  };

  it("pass the checks a model's reply must pass, with nothing left out", () => {
    const checked = filterNarrative(scriptedScorecard(table), table);
    expect(checked.ok && checked.dropped).toBe(0);
    const weekly: FactTable = {
      names: {},
      facts: ["last.outreach", "last.companies", "trend.outreach", "last.answers", "last.committed", "now.overdue", "now.dueThisWeek", "now.freshLeads", "now.claimsEnding", "now.open", "week.start", "week.end"].map((key) => ({ key, value: 2, text: "2", what: "" })),
    };
    const brief = filterNarrative(scriptedWeeklyBrief(weekly), weekly, { verdictSentence: false });
    expect(brief.ok && brief.dropped).toBe(0);
  });
});
