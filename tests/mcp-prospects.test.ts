import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ProspectLane } from "@/generated/prisma/enums";
import { archiveCompany, createCompany } from "@/lib/companies";
import { prisma, withTenant } from "@/lib/db";
import { domainKey, nameKey } from "@/lib/duplicates";
import { activityRows, clearActivity, OWNER_A, tokenCache } from "./helpers/mcp-tools";
import { deleteOAuthClients, mcpClient, resultJson, refusalText, resultText, restoreFetch, routeAppFetches } from "./helpers/oauth";
import { resetAndSeed } from "./helpers/seed";

// The research tools are registered only while the app shows those features (lib/features.ts).
process.env.COPPICE_SHOW_SCOUT = "1";
process.env.COPPICE_SHOW_RESEARCH_BRIEF = "1";

// list_prospects and decide_prospect against the real database and the official client. The
// suggestions are written straight into the tables, as a finished Scout run leaves them: no MCP
// tool can run Prospect Scout, and nothing here calls a model.

const tokenFor = tokenCache();
const B = { userId: "ownerB", workspaceId: "b", role: "owner" } as const;
const PAGE_URL = "https://hackriverbend.example/sponsors";

async function callAs(userId: string, name: string, args: Record<string, unknown> = {}, workspaceId = "a") {
  const client = await mcpClient(await tokenFor(userId));
  return client.callTool({ name, arguments: { workspaceId, ...args } });
}
// The payload without the untrusted-text notice every result starts with.
const json = async (userId: string, name: string, args: Record<string, unknown> = {}, workspaceId = "a") => {
  const { notice, ...rest } = resultJson(await callAs(userId, name, args, workspaceId));
  expect(notice).toContain("untrusted_text");
  return rest;
};
const said = (result: { content?: unknown; isError?: boolean }) => {
  const text = resultText(result);
  try {
    return refusalText(JSON.parse(text)) ?? text;
  } catch {
    return text;
  }
};

type Seed = { name: string; website?: string | null; lane?: ProspectLane; flagged?: boolean; quote?: string };

// A READY run with one page and these suggestions, as Prospect Scout saves them. Ids by name.
async function seedRun(list: Seed[], workspace = OWNER_A): Promise<Record<string, string>> {
  return withTenant(workspace, async (tx) => {
    const run = await tx.prospectRun.create({ data: { workspaceId: workspace.workspaceId, createdById: workspace.userId, status: "READY", summary: { kept: list.length } } });
    await tx.prospectRunPage.create({
      data: { workspaceId: workspace.workspaceId, runId: run.id, position: 1, lane: "PEER_SPONSORS", label: "HackRiverbend sponsors", url: PAGE_URL, finalUrl: PAGE_URL, text: list.map((s) => s.name).join("\n") },
    });
    const ids: Record<string, string> = {};
    for (const s of list) {
      const website = s.website ?? null;
      const row = await tx.prospectCandidate.create({
        data: {
          workspaceId: workspace.workspaceId,
          runId: run.id,
          page: 1,
          name: s.name,
          nameKey: nameKey(s.name),
          website,
          domainKey: domainKey(website),
          lane: s.lane ?? "PEER_SPONSORS",
          quote: s.quote ?? s.name,
          flagged: s.flagged ?? false,
        },
      });
      ids[s.name] = row.id;
    }
    return ids;
  });
}
const statusOf = async (id: string) => (await withTenant(OWNER_A, (tx) => tx.prospectCandidate.findUniqueOrThrow({ where: { id }, select: { status: true } }))).status;
const aiRunCount = () => withTenant(OWNER_A, (tx) => tx.aiRun.count());

beforeAll(async () => {
  routeAppFetches();
  await resetAndSeed();
  await deleteOAuthClients();
});

beforeEach(async () => {
  await prisma.mcpRateLimit.deleteMany();
  await clearActivity();
  await withTenant(OWNER_A, (tx) => tx.prospectRun.deleteMany({ where: { workspaceId: "a" } }));
  await withTenant(B, (tx) => tx.prospectRun.deleteMany({ where: { workspaceId: "b" } }));
  await withTenant(OWNER_A, (tx) => tx.company.deleteMany({ where: { workspaceId: "a" } }));
  await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: true, mcpEnabled: true } });
  await prisma.workspace.update({ where: { id: "b" }, data: { aiEnabled: true, mcpEnabled: true } });
});

afterAll(async () => {
  restoreFetch();
  await deleteOAuthClients();
  await prisma.session.deleteMany();
  await clearActivity();
  await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: false } });
  await prisma.workspace.update({ where: { id: "b" }, data: { aiEnabled: false } });
  await prisma.$disconnect();
});

describe("list_prospects", () => {
  it("lists new suggestions with every page-written field marked untrusted, and the set-aside ones apart", async () => {
    const ids = await seedRun([{ name: "Duke Energy", website: "duke-energy.com", quote: "Duke Energy" }, { name: "Rivet", flagged: true }, { name: "Roche", lane: "CAMPUS_RECRUITERS" }]);
    await withTenant(OWNER_A, (tx) => tx.prospectCandidate.update({ where: { id: ids.Roche }, data: { status: "SET_ASIDE" } }));
    const data = await json("officerA", "list_prospects");
    expect(data.prospects.map((p: { name: { untrusted_text: string } }) => p.name.untrusted_text).sort()).toEqual(["Duke Energy", "Rivet"]);
    expect(data.prospects.find((p: { id: string }) => p.id === ids["Duke Energy"])).toEqual({
      id: ids["Duke Energy"],
      name: { untrusted_text: "Duke Energy" },
      website: { untrusted_text: "duke-energy.com" },
      lane: "PEER_SPONSORS",
      quote: { untrusted_text: "Duke Energy" },
      page: { untrusted_text: "HackRiverbend sponsors" },
      pageUrl: { untrusted_text: PAGE_URL },
      pageTriedToInstructAi: false,
      looksLike: [],
      foundAt: expect.any(String),
    });
    expect(data.prospects.find((p: { id: string }) => p.id === ids.Rivet).pageTriedToInstructAi).toBe(true);
    expect(data.note).toContain("You cannot run Prospect Scout");
    const aside = await json("officerA", "list_prospects", { setAside: true });
    expect(aside.prospects.map((p: { id: string }) => p.id)).toEqual([ids.Roche]);
    const byLane = await json("officerA", "list_prospects", { lane: "CAMPUS_RECRUITERS" });
    expect(byLane.prospects).toEqual([]);
  });

  it("shows nothing while AI is off, and never another workspace's suggestions", async () => {
    await seedRun([{ name: "Rivet" }]);
    await seedRun([{ name: "Other Co" }], B);
    const fromB = await json("ownerB", "list_prospects", {}, "b");
    expect(fromB.prospects.map((p: { name: { untrusted_text: string } }) => p.name.untrusted_text)).toEqual(["Other Co"]);
    expect((await callAs("ownerB", "list_prospects", {}, "a")).isError).toBe(true);
    await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: false } });
    expect(await json("officerA", "list_prospects")).toEqual({ prospects: [], note: expect.stringContaining("only while AI is on") });
  });

  it("refuses a bad cursor", async () => {
    expect((await callAs("officerA", "list_prospects", { cursor: "nope" })).isError).toBe(true);
  });
});

describe("decide_prospect", () => {
  it("adds a suggestion through the normal company save, with where it was found in the notes, and records it", async () => {
    const ids = await seedRun([{ name: "Duke Energy", website: "duke-energy.com" }]);
    const before = await aiRunCount();
    const data = await json("officerA", "decide_prospect", { prospectId: ids["Duke Energy"], decision: "add", industry: "Energy" });
    expect(data).toEqual({ saved: true, companyId: expect.any(String) });
    const company = await withTenant(OWNER_A, (tx) => tx.company.findUniqueOrThrow({ where: { id: data.companyId }, select: { name: true, website: true, industry: true, notes: true } }));
    expect(company).toEqual({ name: "Duke Energy", website: "duke-energy.com", industry: "Energy", notes: `Found by Prospect Scout on HackRiverbend sponsors: "Duke Energy" ${PAGE_URL}` });
    expect(await statusOf(ids["Duke Energy"])).toBe("ADDED");
    expect(await activityRows("a", "officerA")).toMatchObject([{ tool: "decide_prospect", action: "added", companyId: data.companyId, targetId: ids["Duke Energy"] }]);
    expect(await aiRunCount()).toBe(before);

    const again = await callAs("officerA", "decide_prospect", { prospectId: ids["Duke Energy"], decision: "add" });
    expect(again.isError).toBe(true);
    expect(said(again)).toContain("Suggestion");
  });

  it("asks about look-alikes exactly like create_company, and saves once told they are separate", async () => {
    const saved = await createCompany(OWNER_A, { name: "Duke Energy, Inc." });
    if (saved.status !== "saved") throw new Error("flagged");
    const ids = await seedRun([{ name: "Duke Energy" }]);
    const first = await json("officerA", "decide_prospect", { prospectId: ids["Duke Energy"], decision: "add" });
    expect(JSON.stringify(first)).toContain(saved.companyId);
    expect(await statusOf(ids["Duke Energy"])).toBe("NEW");
    expect(await activityRows("a", "officerA")).toEqual([]);
    const second = await json("officerA", "decide_prospect", { prospectId: ids["Duke Energy"], decision: "add", separateFrom: [saved.companyId] });
    expect(second).toMatchObject({ saved: true });
    expect(await statusOf(ids["Duke Energy"])).toBe("ADDED");
  });

  it("sets aside and brings back, recording only real changes, and never shows the suggestion's name in the log line", async () => {
    const ids = await seedRun([{ name: "Rivet" }]);
    expect(await json("officerA", "decide_prospect", { prospectId: ids.Rivet, decision: "set_aside" })).toEqual({ prospectId: ids.Rivet, setAside: true, changed: true });
    expect(await json("officerA", "decide_prospect", { prospectId: ids.Rivet, decision: "set_aside" })).toEqual({ prospectId: ids.Rivet, setAside: true, changed: false });
    expect(await statusOf(ids.Rivet)).toBe("SET_ASIDE");
    expect(await json("officerA", "decide_prospect", { prospectId: ids.Rivet, decision: "bring_back" })).toEqual({ prospectId: ids.Rivet, setAside: false, changed: true });
    expect((await activityRows("a", "officerA")).map((r) => [r.tool, r.action, r.companyId])).toEqual([
      ["decide_prospect", "archived", null],
      ["decide_prospect", "unarchived", null],
    ]);
  });

  it("refuses company fields on anything but add, another workspace's suggestion, and AI off", async () => {
    const ids = await seedRun([{ name: "Rivet" }]);
    const fields = await callAs("officerA", "decide_prospect", { prospectId: ids.Rivet, decision: "set_aside", name: "Other" });
    expect(said(fields)).toBe("Only add takes company fields and separateFrom.");
    const otherIds = await seedRun([{ name: "Other Co" }], B);
    const cross = await callAs("officerA", "decide_prospect", { prospectId: otherIds["Other Co"], decision: "add" });
    expect(cross.isError).toBe(true);
    expect(await statusOf(ids.Rivet)).toBe("NEW");
    expect((await callAs("ownerB", "decide_prospect", { prospectId: ids.Rivet, decision: "set_aside" }, "a")).isError).toBe(true);

    await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: false } });
    const off = await callAs("officerA", "decide_prospect", { prospectId: ids.Rivet, decision: "add" });
    expect(said(off)).toContain("only while AI is on");
    expect(await statusOf(ids.Rivet)).toBe("NEW");
    expect(await activityRows("a", "officerA")).toEqual([]);
  });

  it("still asks about an archived company with the same name before adding", async () => {
    const saved = await createCompany(OWNER_A, { name: "Rivet" });
    if (saved.status !== "saved") throw new Error("flagged");
    await archiveCompany(OWNER_A, saved.companyId);
    const ids = await seedRun([{ name: "Rivet" }]);
    const result = await json("officerA", "decide_prospect", { prospectId: ids.Rivet, decision: "add" });
    expect(result.saved).not.toBe(true);
    expect(await statusOf(ids.Rivet)).toBe("NEW");
  });
});
