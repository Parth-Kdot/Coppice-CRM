import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkTemplate as checkAction } from "@/app/(app)/[workspaceId]/settings/template-actions";
import type { Membership } from "@/lib/authz";
import { AI_OFF_MESSAGE } from "@/lib/ai/run";
import { checkTemplate } from "@/lib/claim-check";
import { prisma, withTenant } from "@/lib/db";
import { addFact } from "@/lib/facts";
import { CONTACT_IN_TEMPLATE } from "@/lib/template-lab/check";
import { TEMPLATE_GONE } from "@/lib/template-lab/propose";
import * as templates from "@/lib/templates";
import { form, redirectTo } from "./helpers/form";
import { answer, apiError, calls, fakeGemini } from "./helpers/gemini";
import { asUser, signedOut } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// "Check with AI" on a template in Settings: one Flash-Lite claim check on the saved text, owners
// only, never on save, nothing stored. Recorded Gemini replies only, real database as app_user.

const OWNER: Membership = { userId: "ownerA", workspaceId: "a", role: "owner" };
const OFFICER: Membership = { userId: "officerA", workspaceId: "a", role: "member" };
const OTHER_ORG: Membership = { userId: "ownerB", workspaceId: "b", role: "owner" };

const BODY = `Hi {{firstName}},

I'm {{senderName}} from {{orgName}}. Our hackathon draws 600 students every spring, and last year Acme sponsored us.

Would you be open to a 15 minute call?

Thanks,
{{senderName}}`;
const OTHER_BODY = "Hi {{firstName}}, this is the other template with a secret line. {{senderName}}, {{orgName}}";

const issues = (...list: { email?: number; quote: string; problem: string }[]) => answer(JSON.stringify({ issues: list.map((i) => ({ email: 1, ...i })) }));
const promptOf = (n = 0) => (calls[n].body.contents as { parts: { text: string }[] }[])[0].parts[0].text;

const template = async (name: string, body = BODY, owner: Membership = OWNER) => {
  const result = await templates.createTemplate(owner, { name, body });
  if (!result.ok) throw new Error(result.error);
  return result.data.templateId;
};
const runs = () => withTenant(OWNER, (tx) => tx.aiRun.findMany({ select: { feature: true, model: true, status: true, error: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }));
const row = (id: string) => withTenant(OWNER, (tx) => tx.template.findUniqueOrThrow({ where: { id }, select: { name: true, body: true, updatedAt: true, archivedAt: true } }));

let base: string;

beforeEach(async () => {
  await resetAndSeed();
  process.env.GEMINI_API_KEY = "test-key";
  await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: true } });
  await prisma.workspace.update({ where: { id: "b" }, data: { aiEnabled: true } });
  base = await template("Spring ask");
  await addFact(OWNER, "The hackathon draws 1,200 attendees.");
  await addFact(OWNER, "Gold sponsors get a booth.");
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("checkTemplate refusals", () => {
  // Each one is refused before the AI is asked, so no call is made and no AiRun row is written.
  const refusedBeforeAnyCall = async (run: () => Promise<unknown>, error: string) => {
    fakeGemini();
    expect(await run()).toEqual({ ok: false, error });
    expect(calls).toHaveLength(0);
    expect(await runs()).toEqual([]);
  };

  it("refuses an officer", async () => {
    await refusedBeforeAnyCall(() => checkTemplate(OFFICER, base), "Only owners can do that.");
  });

  it("refuses a template from another workspace", async () => {
    const theirs = await template("Theirs", BODY, OTHER_ORG);
    await refusedBeforeAnyCall(() => checkTemplate(OWNER, theirs), TEMPLATE_GONE);
    await refusedBeforeAnyCall(() => checkTemplate(OTHER_ORG, base), TEMPLATE_GONE);
  });

  it("refuses an archived template and an unknown id", async () => {
    const archived = await templates.archiveTemplate(OWNER, base);
    expect(archived.ok).toBe(true);
    await refusedBeforeAnyCall(() => checkTemplate(OWNER, base), TEMPLATE_GONE);
    await refusedBeforeAnyCall(() => checkTemplate(OWNER, "no-such-template"), TEMPLATE_GONE);
  });

  it.each([
    ["an email address", `${BODY}\nWrite to sponsors@ourclub.org.`],
    ["a phone number", `${BODY}\nCall me at 765-555-0142.`],
    ["an international phone number", `${BODY}\nCall +44 20 7946 0958.`],
    ["an already masked address", `${BODY}\nWrite to [email].`],
    ["a written-out email address", `${BODY}\nWrite to bob at acme dot com.`],
  ])("refuses a template with %s in it", async (_what, body) => {
    const id = await template("With contact", body);
    await refusedBeforeAnyCall(() => checkTemplate(OWNER, id), CONTACT_IN_TEMPLATE);
  });

  it("refuses while AI is off, with the standard message and no call", async () => {
    await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: false } });
    fakeGemini();
    expect(await checkTemplate(OWNER, base)).toEqual({ ok: false, error: AI_OFF_MESSAGE });
    expect(calls).toHaveLength(0);
  });
});

describe("checkTemplate", () => {
  it("sends the numbered verified facts and this template's text with its placeholders, and nothing else", async () => {
    await template("Other one", OTHER_BODY);
    fakeGemini(issues({ quote: "600 students every spring", problem: "The facts say 1,200 attendees." }));
    const result = await checkTemplate(OWNER, base);
    expect(result).toEqual({
      ok: true,
      data: { templateId: base, body: BODY, ai: [{ kind: "unsupported", quote: "600 students every spring", reason: "The facts say 1,200 attendees." }] },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("models/gemini-3.5-flash-lite:generateContent");
    const prompt = promptOf();
    expect(prompt).toContain("<facts>\n1. The hackathon draws 1,200 attendees.\n2. Gold sponsors get a booth.\n</facts>");
    expect(prompt).toContain(`<email number="1">\n${BODY}\n</email>`);
    expect(prompt).toContain("{{firstName}}");
    expect(prompt).toContain("{{senderName}}");
    expect(prompt).not.toContain("secret line");
    expect(prompt).not.toContain('<email number="2">');
  });

  it("sends < and > as look-alikes and turns a returned quote back before keeping it", async () => {
    const id = await template("Brackets", `${BODY}\nWe ship <10 day> turnarounds for <every> sponsor.`);
    fakeGemini(issues({ quote: "We ship ‹10 day› turnarounds", problem: "No fact mentions turnaround times." }));
    const result = await checkTemplate(OWNER, id);
    expect(promptOf()).toContain("We ship ‹10 day› turnarounds for ‹every› sponsor.");
    expect(promptOf()).not.toContain("<10 day>");
    expect(result).toMatchObject({ ok: true, data: { ai: [{ kind: "unsupported", quote: "We ship <10 day> turnarounds", reason: "No fact mentions turnaround times." }] } });
  });

  it("drops a quote that is not in the stored text, and keeps a quote repeated with other spacing once", async () => {
    fakeGemini(
      issues(
        { quote: "We have 40 sponsors", problem: "Invented." },
        { quote: "last year Acme sponsored us", problem: "No fact says Acme sponsored before." },
        { quote: "last  year ACME\nsponsored us", problem: "Same claim again." },
        { quote: "draws 600 students", problem: "Not this email.", email: 2 },
        { quote: "Hi", problem: "Too short to be a claim." },
      ),
    );
    const result = await checkTemplate(OWNER, base);
    expect(result).toEqual({ ok: true, data: { templateId: base, body: BODY, ai: [{ kind: "unsupported", quote: "last year Acme sponsored us", reason: "No fact says Acme sponsored before." }] } });
  });

  it("returns no findings when the AI lists nothing", async () => {
    fakeGemini(issues());
    expect(await checkTemplate(OWNER, base)).toEqual({ ok: true, data: { templateId: base, body: BODY, ai: [] } });
  });

  it("writes one CLAIM_CHECK AiRun row and leaves the template unchanged", async () => {
    const before = await row(base);
    fakeGemini(issues({ quote: "600 students every spring", problem: "Not in the facts." }));
    await checkTemplate(OWNER, base);
    expect(await runs()).toEqual([{ feature: "CLAIM_CHECK", model: "gemini-3.5-flash-lite", status: "SUCCEEDED", error: null }]);
    expect(await row(base)).toEqual(before);
  });

  it("returns the standard busy message when Flash-Lite is rate limited and the fallback fails too", async () => {
    const limited = () => apiError(429, "Resource exhausted", "RESOURCE_EXHAUSTED");
    fakeGemini(limited(), limited());
    expect(await checkTemplate(OWNER, base)).toEqual({ ok: false, error: "The AI is busy right now. Try again in a minute." });
    expect(calls.map((c) => c.url.match(/models\/([\w.-]+):/)?.[1])).toEqual(["gemini-3.5-flash-lite", "gemini-3.6-flash"]);
  });
});

describe("checkTemplate action", () => {
  const check = (userId: string, fields: Record<string, string>) => asUser(userId, () => checkAction(null, form(fields)));

  it("checks the template for its owner", async () => {
    fakeGemini(issues());
    expect(await check("ownerA", { workspaceId: "a", templateId: base })).toEqual({ ok: true, data: { templateId: base, body: BODY, ai: [] } });
  });

  it("refuses an officer, a non-member and a signed-out visitor through requireOwner, with no call", async () => {
    fakeGemini();
    expect(await check("officerA", { workspaceId: "a", templateId: base })).toEqual({ ok: false, error: "Only owners can change this, and your role here is Officer now." });
    expect(await check("ownerB", { workspaceId: "a", templateId: base })).toEqual({ ok: false, error: "You are not a member of this workspace." });
    await expect(signedOut(() => checkAction(null, form({ workspaceId: "a", templateId: base })))).rejects.toEqual(redirectTo("/signin"));
    expect(calls).toHaveLength(0);
  });

  it("returns not found for a malformed form", async () => {
    expect(await check("ownerA", { workspaceId: "a" })).toEqual({ ok: false, error: "Template not found." });
    expect(await check("ownerA", { templateId: base })).toEqual({ ok: false, error: "Template not found." });
  });
});
