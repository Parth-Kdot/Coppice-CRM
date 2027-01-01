import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiGate, reserveAi } from "@/lib/ai/run";
import { checkMembership, type Membership } from "@/lib/authz";
import { askArchive } from "@/lib/capsule/archive";
import { readCardChunk, startReport } from "@/lib/capsule/report";
import { currentBoardYear } from "@/lib/capsule/year";
import { askCopilot } from "@/lib/copilot";
import { prisma, withTenant } from "@/lib/db";
import { createDemoWorkspace, DEMO_ASSISTANTS, DEMO_EMAIL_DOMAIN, DEMO_SLUG_PREFIX } from "@/lib/demo/create";
import { DEMO_FACTS } from "@/lib/demo/sponsors";
import { PLANTED_CLAIM } from "@/lib/demo/scripts/draft";
import { listActivity } from "@/lib/mcp/activity-list";
import { DEMO_AI_MESSAGE, SCRIPTED_MODEL } from "@/lib/demo/scripted-ai";
import { scriptedCards } from "@/lib/demo/scripts/capsule";
import type { SentNote } from "@/lib/capsule/notes";
import { CANT_CHANGE } from "@/lib/copilot/intent";
import { CANT_ANSWER_MONEY, CANT_ANSWER_OTHER, scriptedCopilot } from "@/lib/demo/scripts/copilot";
import { scriptedScorecard, scriptedWeeklyBrief } from "@/lib/demo/scripts/narrative";
import { checkNewDrafts, draftEmail } from "@/lib/drafts";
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

  it("answers common questions with their own intents, and money questions honestly", () => {
    const input = {
      industries: ["Battery cells", "Software"],
      shown: [],
      guideIds: ["claims", "release", "templates-stats"],
      companies: [
        { id: "c1", name: "Voltline Motors" },
        { id: "c2", name: "Brightcell Batteries" },
        { id: "c3", name: "Brightcell Batteries Inc" },
        { id: "c4", name: "Pitlane Parts Co" },
      ],
      people: [
        { id: "u1", name: "Taylor Brooks" },
        { id: "u2", name: "Riley Chen" },
        { id: "u3", name: "Jordan Alvarez" },
      ],
    };
    const ask = (question: string) => scriptedCopilot({ ...input, question });
    // Nothing in the log records money: an honest sentence, never a list of companies.
    for (const question of ["Which sponsors gave us the most money last year?", "How much did Voltline pay?", "What's our total budget?", "Tell me a joke"]) {
      const answer = ask(question);
      expect(answer.view, question).toBe("none");
      expect(answer.filter, question).toBeNull();
    }
    expect(ask("Which sponsors gave us the most money last year?").reply).toBe(CANT_ANSWER_MONEY);
    // A question the script doesn't understand is not answered with the default list either.
    expect(ask("Is the club doing well?").view).toBe("none");
    expect(ask("What is the meaning of all this?").view).toBe("none");
    // What to do now is a plan.
    for (const question of ["Who should I email today?", "What should I do today?", "What should I work on first?"]) expect(ask(question).view, question).toBe("plan");
    // Who is due this week is a list of who is due, and a request to change something is refused.
    expect(ask("Who should I follow up with this week?")).toMatchObject({ view: "companies", filter: { due: "due_this_week" } });
    for (const question of ["Delete all declined companies", "can you archive the old ones", "Mark Voltline Motors as committed"]) {
      expect(ask(question), question).toMatchObject({ view: "none", reply: CANT_CHANGE, filter: null });
    }
    // Replies, and the ones still waiting on one.
    expect(ask("Who has replied?").filter?.stages).toEqual(["REPLIED", "IN_CONVERSATION"]);
    expect(ask("Who is waiting on a reply?").filter?.stages).toEqual(["CONTACTED"]);
    expect(ask("Which companies haven't replied yet?").filter?.stages).toEqual(["CONTACTED"]);
    // Commitments, newest first.
    for (const question of ["Who committed?", "Who are our sponsors this year?"]) {
      expect(ask(question).filter, question).toMatchObject({ stages: ["COMMITTED"], sort: "recently_contacted" });
    }
    expect(ask("Show me fresh leads").filter?.neverContacted).toBe(true);
    // A company named anywhere in the workspace, by its full name or a word only it starts with.
    expect(ask("How is Voltline Motors doing?")).toMatchObject({ view: "company", company: { id: null, name: "Voltline Motors" } });
    expect(ask("what's the latest on voltline")).toMatchObject({ view: "company", company: { name: "Voltline Motors" } });
    expect(ask("Brightcell Batteries Inc")).toMatchObject({ view: "company", company: { name: "Brightcell Batteries Inc" } });
    // Two companies share "Brightcell": a name to look up, which lists both.
    expect(ask("tell me about brightcell")).toMatchObject({ view: "company", company: { name: "brightcell" } });
    // Templates that work best are the numbers, not the guide.
    expect(ask("What templates work best?").view).toBe("stats");
    expect(ask("Which template gets the most replies?").view).toBe("stats");
    // Totals by stage, while one stage is still a list with its count.
    for (const question of ["How many companies are committed and how many declined?", "How many companies are at each stage?", "What's the breakdown of our pipeline?"]) {
      expect(ask(question), question).toMatchObject({ view: "stages", filter: null });
    }
    expect(ask("How many companies have replied?").filter?.stages).toEqual(["REPLIED", "IN_CONVERSATION"]);
    // Claims that run out soon, and one teammate's companies.
    expect(ask("Whose claims are expiring?").filter?.claim).toBe("ending");
    expect(ask("Which claims run out this week?").filter).toMatchObject({ claim: "ending", due: "any" });
    expect(ask("What does Riley have?").filter?.heldBy).toBe("Riley");
    expect(ask("Jordan's claims").filter?.heldBy).toBe("Jordan");
    expect(ask("What does Priya have?")).toMatchObject({ view: "none", filter: null });
    expect(ask("what do I have?").filter?.claim).toBe("mine");
  });

  it("runs the new intents against the demo's own data", async () => {
    const asked = async (question: string) => {
      const result = await askCopilot(owner, { threadId: null, question });
      if (!result.ok) throw new Error(result.error);
      return result.data;
    };
    const money = await asked("Which sponsors gave us the most money last year?");
    expect(money).toMatchObject({ view: "none", rows: [], total: 0 });
    expect(money.reply).toBe(CANT_ANSWER_MONEY);
    expect(money.suggestions).toHaveLength(4);
    // An off-topic question keeps its own sentence: it passes the reply checks, so it isn't swapped
    // for the generic one about amounts.
    const weather = await asked("What is the weather tomorrow?");
    expect(weather).toMatchObject({ view: "none", reply: CANT_ANSWER_OTHER, rows: [] });
    expect((await asked("Is the club doing well?")).reply).toBe(CANT_ANSWER_OTHER);
    const riley = await asked("What does Riley have?");
    expect(riley.view).toBe("companies");
    expect(riley.total).toBeGreaterThan(0);
    expect(riley.rows.every((r) => r.claim.holderName?.startsWith("Riley"))).toBe(true);
    expect(riley.chips.map((c) => c.label)).toContain("Held by Riley");
    const today = await asked("Who should I email today?");
    expect(today.view).toBe("plan");
    expect(today.rows.length).toBeGreaterThan(0);
    const waiting = await asked("Who is waiting on a reply?");
    expect(waiting.rows.every((r) => r.stage === "CONTACTED")).toBe(true);
    // The planted look-alike pair lists both, each tagged as a possible duplicate.
    const pair = await asked("Tell me about Brightcell");
    expect(pair.rows.map((r) => [r.name, r.duplicate])).toEqual([
      ["Brightcell Batteries", true],
      ["Brightcell Batteries Inc", true],
    ]);
    expect((await asked("Who is waiting on a reply?")).rows.some((r) => r.duplicate)).toBe(false);
    const named = await asked("How is Voltline Motors doing?");
    expect(named.view).toBe("company");
    expect(named.company?.name).toBe("Voltline Motors");
    expect(calls).toHaveLength(0);
  });

  it("builds Time Capsule cards from each company's notes", async () => {
    const start = await startReport(owner, await currentBoardYear(owner.workspaceId));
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

  it("finds the companies that replied but have no follow-up date", async () => {
    const result = await askCopilot(owner, { threadId: null, question: "Which companies replied but have no follow-up?" });
    if (!result.ok) throw new Error(result.error);
    expect(result.data.filter?.due).toBe("no_date");
    expect(result.data.filter?.stages).toEqual(expect.arrayContaining(["REPLIED"]));
    expect(result.data.total).toBeGreaterThan(0);
    const input = { industries: [], shown: [], guideIds: [] };
    for (const question of ["Who's overdue?", "What's due this week?", "Plan my 30 minutes", "Which companies replied but have no follow-up?"]) {
      expect(scriptedCopilot({ ...input, question }).view).not.toBe("none");
    }
  });

  it("weaves verified facts into first touches and plants one claim the check flags", async () => {
    const target = await company("Voltline Motors");
    const first = await draftEmail(owner, target.id, { kind: "FIRST_TOUCH", contactId: target.contacts[0]?.id ?? null, note: null });
    if (!first.ok) throw new Error(first.error);
    const facts: readonly string[] = DEMO_FACTS;
    expect(first.data.every((d) => facts.some((f) => d.body.toLowerCase().includes(f.replace(/\.$/, "").toLowerCase())))).toBe(true);
    expect(first.data[0].body).not.toContain(PLANTED_CLAIM);
    expect(first.data[1].body).toContain(PLANTED_CLAIM);
    const checks = await checkNewDrafts(owner, first.data.map((d) => d.id));
    expect(checks[first.data[0].id].ai).toHaveLength(0);
    expect(checks[first.data[1].id].ai.some((f) => f.quote.includes("regional race"))).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("shortens a note that lists what a company gave, and keeps the note as the quote", () => {
    const note = { id: "n1", kind: "company", companyId: "c", companyName: "Tessellate Data", text: "Committed $2,000 in cloud credits for the telemetry dashboards. Answers fastest on LinkedIn." } as SentNote;
    const read = scriptedCards([{ key: "c1", companyId: "c", name: "Tessellate Data", notes: [note] }], new Map([[note.id, note]]));
    expect(read.companies[0]!.bullets!.map((b) => [b?.text, b?.quote])).toEqual([
      ["They committed $2,000 in cloud credits.", "Committed $2,000 in cloud credits for the telemetry dashboards."],
      ["Answers fastest on LinkedIn.", "Answers fastest on LinkedIn."],
    ]);
  });

  it("finds the notes by what was asked about, not by the verb", async () => {
    const result = await askArchive(owner, "Who prefers LinkedIn?");
    if (!result.ok || result.data.status !== "answered") throw new Error("no answer");
    expect(result.data.footnotes.some((f) => f.quote?.includes("Answers fastest on LinkedIn"))).toBe(true);
    for (const f of result.data.footnotes) expect(f.quote ?? "LinkedIn").toMatch(/LinkedIn/);
  });

  it("answers who the contact was at one company from that company's notes only", async () => {
    const result = await askArchive(owner, "Who was our contact at Voltline Motors?");
    if (!result.ok) throw new Error(result.error);
    if (result.data.status !== "answered") throw new Error(result.data.status);
    expect(result.data.footnotes.length).toBeGreaterThan(0);
    expect(result.data.footnotes.every((f) => f.companyName === "Voltline Motors")).toBe(true);
    // Every quote is from the one company asked about, so none repeats its name in front.
    expect(result.data.sentences.every((x) => !x.text.startsWith("Voltline Motors:"))).toBe(true);
    // Code leads with the contacts themselves, from the Contact table, and the last touch.
    expect(result.data.lead).toMatch(/^Your contacts at Voltline Motors are Dana Whitfield \(University Relations Lead\) and Jonah Feld \(Powertrain Engineer\)\. .+ last reached out on LinkedIn on [A-Z][a-z]{2} \d{1,2}, with no reply yet\.$/);
    expect(result.data.sentences.some((x) => x.text.includes("Dana answers email on Mondays"))).toBe(true);
  });

  it("never says no reply yet about a sponsor that answered", async () => {
    const result = await askArchive(owner, "Who was our contact at Mapleforge Machining?");
    if (!result.ok || result.data.status !== "answered") throw new Error("no answer");
    expect(result.data.lead).toContain("last reached out");
    expect(result.data.lead).not.toContain("no reply");
  });

  it("files what a company gives, and what it needs by a date, under Promises made", () => {
    const text = "In-kind: 10 seats of CFD and FEA software for the season, renewed each August. Raul needs final CAD by Nov 1 to fit their schedule.";
    const note = { id: "n1", kind: "company", companyId: "c", companyName: "Mapleforge", text } as SentNote;
    const read = scriptedCards([{ key: "c1", companyId: "c", name: "Mapleforge", notes: [note] }], new Map([[note.id, note]]));
    expect(read.companies[0]!.bullets!.map((b) => b?.section)).toEqual(["promises", "promises"]);
  });

  it("answers when companies answer with timing from the outreach dates, not a list of who was met", async () => {
    const result = await askArchive(owner, "When do companies answer about the career fair?");
    if (!result.ok) throw new Error(result.error);
    if (result.data.status !== "answered") throw new Error(result.data.status);
    expect(result.data.lead).toMatch(/^Companies usually answered \d+ days? after these notes: \d+ of the \d+ companies they cover answered/);
    expect(result.data.sentences.every((x) => !x.text.startsWith("The closest notes"))).toBe(true);
  });

  it("suggests what to say next to one company from its real history", async () => {
    const result = await askCopilot(owner, { threadId: null, question: "What should I say to Voltline Motors next?" });
    if (!result.ok) throw new Error(result.error);
    expect(result.data.view).toBe("company");
    expect(result.data.reply).toMatch(/^The last touch was a LinkedIn message from .+ on [A-Z][a-z]{2} \d{1,2}, with no reply yet\. A short follow-up email to Dana Whitfield that adds one new detail is a good next step\./);
  });

  it("shows a few recent changes made by named assistants", async () => {
    const items = await listActivity(owner, { aiOn: true });
    expect(items.length).toBeGreaterThan(0);
    const names: string[] = DEMO_ASSISTANTS.map((a) => a.name);
    expect(items.every((i) => i.assistant !== null && names.includes(i.assistant))).toBe(true);
    expect(items.some((i) => i.verb.length > 0 && i.label?.kind === "name")).toBe(true);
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

  it("names the winning template with its rate and sends, compares the others, and says what to try", () => {
    const rated: FactTable = {
      names: { t1: "Career fair thank-you", t2: "Cold intro", t3: "Alumni ask" },
      facts: [
        { key: "rule.minSends", value: 20, text: "20", what: "" },
        { key: "rule.maturityDays", value: 14, text: "14", what: "" },
        { key: "verdict.best", value: "Career fair thank-you", text: "Career fair thank-you", what: "" },
        { key: "verdict.rated", value: 3, text: "3", what: "" },
        ...(
          [
            ["t1", "Career fair thank-you", 27, 24, "63%"],
            ["t2", "Cold intro", 40, 36, "11%"],
            ["t3", "Alumni ask", 25, 22, "27%"],
          ] as const
        ).flatMap(([t, name, sent, counted, rate]) => [
          { key: `${t}.name`, value: name, text: name, what: "" },
          { key: `${t}.sent`, value: sent, text: String(sent), what: "" },
          { key: `${t}.counted`, value: counted, text: String(counted), what: "" },
          { key: `${t}.rate`, value: rate, text: rate, what: "" },
          { key: `${t}.status`, value: "rated", text: "rated", what: "" },
          { key: `${t}.inUse`, value: "in use", text: "in use", what: "" },
        ]),
        { key: "noTemplate.sent", value: 0, text: "0", what: "" },
        { key: "gaps.maturing", value: 0, text: "0", what: "" },
        { key: "gaps.repliedUnmarked", value: 0, text: "0", what: "" },
        { key: "gaps.noTemplate", value: 0, text: "0", what: "" },
      ],
    };
    const checked = filterNarrative(scriptedScorecard(rated), rated);
    if (!checked.ok) throw new Error("rejected");
    expect(checked.dropped).toBe(0);
    const segments = checked.paragraphs.flatMap((p) => p.segments);
    const keys = segments.flatMap((s) => (s.fact ? [s.fact] : []));
    expect(keys).toEqual(expect.arrayContaining(["t1.rate", "t1.counted", "t2.rate", "t3.rate"]));
    expect(segments.some((s) => s.text !== null && /try next/i.test(s.text))).toBe(true);
  });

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
