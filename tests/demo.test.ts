import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aiGate } from "@/lib/ai/run";
import { checkMembership, AuthzError } from "@/lib/authz";
import { dbNow } from "@/lib/claims";
import { prisma, withTenant } from "@/lib/db";
import { createDemoWorkspace, DEMO_EMAIL_DOMAIN, DEMO_SLUG_PREFIX, DEMO_TTL_MS, isDemoWorkspace, sweepDemoWorkspaces } from "@/lib/demo/create";
import { DEMO_AI_MESSAGE } from "@/lib/demo/scripted-ai";
import { DEMO_SPONSORS } from "@/lib/demo/sponsors";
import { draftEmail } from "@/lib/drafts";
import { calls, fakeGemini } from "./helpers/gemini";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

async function clearDemos() {
  await prisma.workspace.deleteMany({ where: { slug: { startsWith: DEMO_SLUG_PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } });
}

beforeEach(async () => {
  await resetAndSeed();
  await clearDemos();
});
afterAll(clearDemos);

describe("try-it demo workspace", () => {
  it("gives each visitor a private copy of the made-up sponsors", async () => {
    const one = await createDemoWorkspace();
    const two = await createDemoWorkspace();
    expect(one && two).toBeTruthy();
    if (!one || !two) return;
    expect(one.workspaceId).not.toBe(two.workspaceId);
    expect(await isDemoWorkspace(one.workspaceId)).toBe(true);
    expect(await isDemoWorkspace("a")).toBe(false);

    const companies = await withTenant(one, (tx) => tx.company.findMany({ where: { workspaceId: one.workspaceId }, select: { name: true, website: true } }));
    expect(companies).toHaveLength(DEMO_SPONSORS.length);
    expect(companies.every((c) => c.website?.endsWith(".example.com"))).toBe(true);

    // A visitor is not a member of another visitor's copy, or of a real workspace.
    await expect(checkMembership(one.userId, two.workspaceId)).rejects.toBeInstanceOf(AuthzError);
    await expect(checkMembership(one.userId, "a")).rejects.toBeInstanceOf(AuthzError);
    const seen = await withTenant({ userId: one.userId, workspaceId: two.workspaceId }, (tx) => tx.company.count({ where: { workspaceId: two.workspaceId } }));
    expect(seen).toBe(0);
  });

  it("answers drafts from the script and never calls a model", async () => {
    fakeGemini();
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const company = await withTenant(copy, (tx) =>
      tx.company.findFirstOrThrow({ where: { workspaceId: copy.workspaceId, name: "Voltline Motors" }, select: { id: true, contacts: { select: { id: true } } } }),
    );
    const result = await draftEmail(copy, company.id, { kind: "FIRST_TOUCH", contactId: company.contacts[0].id, note: null });
    expect(calls).toHaveLength(0);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.length).toBeGreaterThan(0);
  });

  it("refuses AI features that have no script, before they fetch anything", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    expect(await aiGate(copy, "RESEARCH_READ")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
    expect(await aiGate(copy, "SCOUT_READ")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
  });

  it("deletes expired copies and their users, and nothing else", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const later = new Date((await dbNow()).getTime() + DEMO_TTL_MS + 1000);
    const left = await sweepDemoWorkspaces(later);
    expect(left.live).toBe(0);
    expect(await prisma.workspace.findUnique({ where: { id: copy.workspaceId } })).toBeNull();
    expect(await prisma.user.count({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } })).toBe(0);
    expect(await prisma.workspace.findUnique({ where: { id: "a" } })).not.toBeNull();
  });
});
