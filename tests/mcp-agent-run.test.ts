import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { claimCompany, dbToday, logOutreach } from "@/lib/claims";
import { addContact, archiveCompany, createCompany } from "@/lib/companies";
import { listDuplicateReview } from "@/lib/company-pairs";
import { prisma, withTenant } from "@/lib/db";
import { freeMailTypo, nameKey } from "@/lib/duplicates";
import { nextStepFor } from "@/lib/mcp/tools/shared";
import { addSource } from "@/lib/research/sources";
import { clearActivity, OWNER_A, setMcp, tokenCache } from "./helpers/mcp-tools";
import { deleteOAuthClients, mcpClient, resultJson, resultText, restoreFetch, routeAppFetches } from "./helpers/oauth";
import { resetAndSeed } from "./helpers/seed";

// The research tools are registered only while the app shows those features (lib/features.ts).
process.env.COPPICE_SHOW_SCOUT = "1";
process.env.COPPICE_SHOW_RESEARCH_BRIEF = "1";

// What two agents found driving a whole club season through the MCP server (Dec 13): a replayed
// log echoing the retry's date, a reused clientKey called "not found", replies with no way forward,
// follow-up days given only as UTC timestamps, no "Needs an owner" list, contact details in facts,
// free-mail typos, the look-alike default archiving the worked company, and an import count that
// left out rows with a blank status. Seed: workspace "a" (ownerA owner, officerA officer).

const tokenFor = tokenCache();
const OFFICER = { userId: "officerA", workspaceId: "a", role: "member" } as const;

async function callAs(userId: string, name: string, args: Record<string, unknown> = {}) {
  const client = await mcpClient(await tokenFor(userId));
  return client.callTool({ name, arguments: { workspaceId: "a", ...args } });
}
const json = async (userId: string, name: string, args: Record<string, unknown> = {}) => resultJson(await callAs(userId, name, args));

async function company(name: string, fields: { website?: string } = {}) {
  const result = await createCompany(OWNER_A, { name, ...fields });
  if (result.status !== "saved") throw new Error("seed company flagged");
  return result.companyId;
}
const must = <T>(r: { ok: true; data: T } | { ok: false; error: string }) => {
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

beforeAll(async () => {
  routeAppFetches();
  await resetAndSeed();
  await deleteOAuthClients();
});

beforeEach(async () => {
  await prisma.mcpRateLimit.deleteMany();
  await clearActivity();
  await withTenant(OWNER_A, (tx) => tx.company.deleteMany({ where: { workspaceId: "a" } }));
  await withTenant(OWNER_A, (tx) => tx.factSheetItem.deleteMany({ where: { workspaceId: "a" } }));
  await withTenant(OWNER_A, (tx) => tx.researchSource.deleteMany({ where: { workspaceId: "a" } }));
  await setMcp("a", true);
});

afterAll(async () => {
  restoreFetch();
  await deleteOAuthClients();
  await prisma.session.deleteMany();
  await clearActivity();
  await prisma.$disconnect();
});

describe("log_outreach replays", () => {
  it("answers a retry with the saved entry and date, never the retry's arguments", async () => {
    const id = await company("Hatch");
    must(await claimCompany(OWNER_A, id));
    const today = await dbToday("a");
    const key = "0b6a8f2e-1d3c-4e5f-9a7b-2c4d6e8f0a1b";
    const first = await json("ownerA", "log_outreach", { companyId: id, channel: "EMAIL", followUpOn: addDays(today, 2), clientKey: key });
    expect(first).toMatchObject({ logged: true, followUpOn: addDays(today, 2) });
    expect(first).not.toHaveProperty("replayed");

    const retry = await json("ownerA", "log_outreach", { companyId: id, channel: "LINKEDIN", followUpOn: addDays(today, 5), clientKey: key });
    expect(retry).toMatchObject({ logged: true, replayed: true, outreachId: first.outreachId, channel: "EMAIL", nextFollowUpOn: addDays(today, 2) });
    expect(retry).not.toHaveProperty("followUpOn");
    expect(await withTenant(OWNER_A, (tx) => tx.outreach.count({ where: { companyId: id } }))).toBe(1);
  });

  it("says a clientKey was used on another company instead of 'Company not found.'", async () => {
    const a = await company("Alpha Corp");
    const b = await company("Beta Corp");
    must(await claimCompany(OWNER_A, a));
    must(await claimCompany(OWNER_A, b));
    const key = "7c1e2d3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
    const followUpOn = addDays(await dbToday("a"), 3);
    expect((await callAs("ownerA", "log_outreach", { companyId: a, channel: "EMAIL", followUpOn, clientKey: key })).isError).toBeFalsy();
    const reused = await callAs("ownerA", "log_outreach", { companyId: b, channel: "EMAIL", followUpOn, clientKey: key });
    expect(reused.isError).toBe(true);
    expect(resultText(reused)).toMatch(/already used for an outreach entry on another company/);
    expect(await withTenant(OWNER_A, (tx) => tx.outreach.count({ where: { companyId: b } }))).toBe(0);
  });
});

describe("refusals carry a next step in Coppice's own words", () => {
  it("adds nextStep to a claim conflict, with only the holder's name wrapped as untrusted", async () => {
    const id = await company("Mouser");
    must(await claimCompany(OFFICER, id));
    const result = await callAs("ownerA", "claim_company", { companyId: id });
    expect(result.isError).toBe(true);
    const body = JSON.parse(resultText(result));
    expect(body.error).toMatch(/^Someone else claimed this first/);
    expect(body.holder).toEqual({ untrusted_text: "officerA" });
    expect(body.nextStep).toMatch(/release_claim with force: true/);
  });

  it("says a company is archived when claiming it, with how to bring it back", async () => {
    const id = await company("Gene Haas");
    must(await archiveCompany(OWNER_A, id));
    const body = JSON.parse(resultText(await callAs("ownerA", "claim_company", { companyId: id })));
    expect(body.error).toBe("This company is archived. Unarchive it first.");
    expect(body.nextStep).toMatch(/set_company_archived with archived: false/);
  });

  it("maps web wording to the MCP fix", () => {
    expect(nextStepFor("Some rows would import as Committed or Declined. Tick that those are right, then import.")).toMatch(/mapping\.closedConfirmed: true/);
    expect(nextStepFor("End the experiment first.")).toMatch(/end_experiment/);
    expect(nextStepFor("You haven't claimed this company.")).toMatch(/force: true/);
    expect(nextStepFor("Claim this company before logging outreach. Nothing was saved.")).toMatch(/claim_company/);
    expect(nextStepFor("Something else.")).toBeNull();
  });
});

describe("follow-up days and the queue", () => {
  it("gives each follow-up as a plain day beside the timestamp", async () => {
    const id = await company("Composites Canada");
    must(await claimCompany(OWNER_A, id));
    const day = addDays(await dbToday("a"), 4);
    must(await logOutreach(OWNER_A, id, { channel: "EMAIL", note: null, followUpOn: day }));
    const list = await json("ownerA", "list_companies");
    expect(list.companies[0]).toMatchObject({ nextFollowUpOn: day, nextFollowUpAt: expect.stringMatching(/T0[45]:00:00\.000Z$/) });
    expect((await json("ownerA", "list_my_claims")).claims[0].nextFollowUpOn).toBe(day);
  });

  it("lists Replied companies nobody holds under needsAnOwner, with today and each row's stage", async () => {
    const id = await company("Lenovo Foundation");
    const due = await company("Amazon");
    const today = await dbToday("a");
    must(await claimCompany(OWNER_A, id));
    must(await logOutreach(OWNER_A, id, { channel: "EMAIL", note: null, followUpOn: addDays(today, 7) }));
    await withTenant(OWNER_A, (tx) => tx.company.update({ where: { id }, data: { stage: "REPLIED", claimedById: null, claimExpiresAt: null } }));
    must(await claimCompany(OWNER_A, due));
    must(await logOutreach(OWNER_A, due, { channel: "EMAIL", note: null, followUpOn: today }));

    const queue = await json("ownerA", "get_follow_up_queue");
    expect(queue.today).toBe(today);
    expect(queue.due).toEqual([expect.objectContaining({ id: due, stage: "CONTACTED", nextFollowUpOn: today })]);
    expect(queue.needsAnOwner).toEqual([{ id, name: { untrusted_text: "Lenovo Foundation" }, stage: "REPLIED", nextFollowUpOn: addDays(today, 7), nextFollowUpAt: expect.any(String) }]);
    expect(queue.needsAnOwnerCount).toBe(1);
    // Only your own companies: the shared list is left out.
    expect(await json("ownerA", "get_follow_up_queue", { onlyMine: true })).not.toHaveProperty("needsAnOwner");
  });
});

describe("facts, contacts and templates", () => {
  it("refuses a fact with an email address or a phone number, saving nothing", async () => {
    for (const text of ["Email us at team@example.com", "Call 765-555-0142 for the race schedule."]) {
      const result = await callAs("ownerA", "save_fact", { text });
      expect(result.isError).toBe(true);
      expect(resultText(result)).toMatch(/can't hold an email address or a phone number/);
    }
    expect(await withTenant(OWNER_A, (tx) => tx.factSheetItem.count({ where: { workspaceId: "a" } }))).toBe(0);
    expect((await json("ownerA", "save_fact", { text: "Our car finished third in 2025." })).saved).toBe(true);
  });

  it("warns about free-mail typos, and never quotes the website in its own words", async () => {
    const id = await company("Hatch", { website: "hatchengineering.com" });
    const typo = await json("ownerA", "save_contact", { companyId: id, name: "Jo", email: "jo@gmial.com" });
    expect(typo).toMatchObject({ saved: true, likelyDomain: "gmail.com" });
    const near = await json("ownerA", "save_contact", { companyId: id, name: "Al", email: "al@hatchengineerng.com" });
    expect(near).toMatchObject({ saved: true, websiteDomain: { untrusted_text: "hatchengineering.com" } });
    expect(near.warning).not.toContain("hatchengineering");
  });

  it("checks free-mail domains and slipped endings", () => {
    expect(freeMailTypo("jo@gmial.com")).toBe("gmail.com");
    expect(freeMailTypo("jo@gmail.con")).toBe("gmail.com");
    expect(freeMailTypo("jo@hotmial.com")).toBe("hotmail.com");
    expect(freeMailTypo("jo@school.ed")).toBe("school.edu");
    expect(freeMailTypo("jo@gmail.com")).toBeNull();
    expect(freeMailTypo("jo@acme.com")).toBeNull();
    expect(freeMailTypo("jo@mail.com")).toBeNull();
    expect(freeMailTypo(null)).toBeNull();
  });

  it("hints at contactId when prepare_email greets 'there' though the company has contacts", async () => {
    const id = await company("Ridgeway");
    must(await addContact(OWNER_A, id, { name: "Priya Nair", email: "priya@ridgeway.example.com", title: null }));
    const draft = await json("ownerA", "prepare_email", { companyId: id, text: "Hi {{firstName}}, from {{senderName}} at {{orgName}}." });
    expect(draft.contactHint).toMatch(/send one's id/);
  });
});

describe("look-alikes, archiving and paging", () => {
  it("keeps the company someone has worked, not the older untouched one", async () => {
    const older = await company("Quillon Software");
    // A second row with the same name, as an import that skipped no look-alike leaves behind.
    const later = new Date(Date.now() + 60_000);
    const newerId = (
      await withTenant(OWNER_A, (tx) => tx.company.create({ data: { workspaceId: "a", name: "Quillon Software Inc.", nameKey: nameKey("Quillon Software"), createdAt: later, updatedAt: later } }))
    ).id;
    must(await claimCompany(OFFICER, newerId));
    const [pair] = await listDuplicateReview(OWNER_A);
    expect([pair.a.id, pair.b.id].sort()).toEqual([older, newerId].sort());
    expect(pair.keepId).toBe(newerId);
  });

  it("says whose live claim an owner's archive cleared", async () => {
    const id = await company("Multimatic");
    must(await claimCompany(OFFICER, id));
    const result = await json("ownerA", "set_company_archived", { companyId: id, archived: true });
    expect(result).toMatchObject({ archived: true, changed: true, clearedClaimOf: { untrusted_text: "officerA" } });
    const own = await company("Aturapower");
    must(await claimCompany(OWNER_A, own));
    expect(await json("ownerA", "set_company_archived", { companyId: own, archived: true })).not.toHaveProperty("clearedClaimOf");
  });

  it("shows each research source's Prospect Scout lane", async () => {
    must(await addSource(OWNER_A, "https://example.com/sponsors", "Sponsors page", "LOCAL_EMPLOYERS"));
    must(await addSource(OWNER_A, "https://example.com/careers", "Careers page"));
    const sources = (await json("ownerA", "list_research_sources")).sources as { label: { untrusted_text: string }; scoutLane: string | null }[];
    expect(sources.map((s) => [s.label.untrusted_text, s.scoutLane])).toEqual([
      ["Careers page", null],
      ["Sponsors page", "LOCAL_EMPLOYERS"],
    ]);
  });
});

describe("list_members", () => {
  it("counts live claims apart from claims that ran out, and says where settings live", async () => {
    const live = await company("Live Co");
    const expired = await company("Expired Co");
    must(await claimCompany(OFFICER, live));
    must(await claimCompany(OFFICER, expired));
    await withTenant(OWNER_A, (tx) => tx.company.update({ where: { id: expired }, data: { claimExpiresAt: new Date(Date.now() - 60_000) } }));
    const data = await json("ownerA", "list_members");
    const officer = data.members.find((m: { userId?: string }) => m.userId === "officerA");
    expect(officer).toMatchObject({ claimsHeld: 2, liveClaims: 1 });
    expect(data.settingsNote).toMatch(/under Settings/);
  });
});

describe("preview_import", () => {
  it("counts rows with a blank status as Not contacted", async () => {
    const csv = "Organization,Status\nAturapower,Successful\nHatch,Sent\nLenovo,\nPretium,To do\n";
    const preview = await json("ownerA", "preview_import", { csv });
    const total = Object.values(preview.rowsByStage as Record<string, number>).reduce((n, c) => n + c, 0);
    expect(total).toBe(preview.importableRows);
    expect(preview.rowsByStage.NOT_CONTACTED).toBeGreaterThanOrEqual(1);
  });
});
