import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateAiSettings } from "@/app/(app)/[workspaceId]/settings/actions";
import { prisma } from "@/lib/db";
import { DEMO_SLUG_PREFIX } from "@/lib/demo/create";
import { ACCOUNT_DELETED, AI_TAKEN_BY_COOWNER, AI_TAKEN_BY_YOU, createRefusal, DELETED_LIMIT_MESSAGE, MAX_DELETED_WORKSPACES } from "@/lib/workspace-rules";
import { form } from "./helpers/form";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// Switching AI on is approved at once by a rule: it is refused only when one of the workspace's
// owners already owns another workspace with AI on. Seed: ownerA owns "a", ownerB owns "b".

const OK = { ok: true, data: undefined };
const turnOn = (user: string, workspaceId: string, limit = "300") => asUser(user, () => updateAiSettings(null, form({ workspaceId, enabled: "on", limit })));
const turnOff = (user: string, workspaceId: string) => asUser(user, () => updateAiSettings(null, form({ workspaceId, limit: "300" })));
const aiOn = async (workspaceId: string) => (await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { aiEnabled: true } })).aiEnabled;
const own = (userId: string, workspaceId: string) =>
  prisma.membership.create({ data: { id: `m-${userId}-${workspaceId}`, workspaceId, userId, role: "owner", createdAt: new Date() } });
const workspace = (id: string, name: string, slug = id) => prisma.workspace.create({ data: { id, name, slug, createdAt: new Date() } });

beforeEach(async () => {
  await resetAndSeed();
  delete process.env.WORKSPACE_CREATOR_EMAILS;
});

afterEach(() => {
  delete process.env.WORKSPACE_CREATOR_EMAILS;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("the AI switch: one workspace with AI on per owner", () => {
  it("turns on at once for an owner's first workspace", async () => {
    expect(await turnOn("ownerA", "a")).toEqual(OK);
    expect(await aiOn("a")).toBe(true);
  });

  it("refuses a second workspace of the same owner, and names the first", async () => {
    await workspace("a2", "Org A Two");
    await own("ownerA", "a2");
    expect(await turnOn("ownerA", "a")).toEqual(OK);
    expect(await turnOn("ownerA", "a2")).toEqual({ ok: false, error: AI_TAKEN_BY_YOU("Org A") });
    expect(await aiOn("a2")).toBe(false);
  });

  it("allows the second once AI is off in the first", async () => {
    await workspace("a2", "Org A Two");
    await own("ownerA", "a2");
    await turnOn("ownerA", "a");
    await turnOff("ownerA", "a");
    expect(await turnOn("ownerA", "a2")).toEqual(OK);
    expect(await aiOn("a2")).toBe(true);
  });

  it("refuses when a co-owner holds the other workspace, without naming it", async () => {
    // ownerB owns "b" with AI on and is also an owner of "a". ownerA presses the switch in "a".
    await turnOn("ownerB", "b");
    await own("ownerB", "a");
    const result = await turnOn("ownerA", "a");
    expect(result).toEqual({ ok: false, error: AI_TAKEN_BY_COOWNER });
    expect(result).not.toEqual(expect.objectContaining({ error: expect.stringContaining("Org B") }));
    expect(await aiOn("a")).toBe(false);
  });

  it("does not count a workspace where the person is only an officer", async () => {
    await prisma.workspace.update({ where: { id: "b" }, data: { aiEnabled: true } });
    await prisma.membership.create({ data: { id: "m-ownerA-b", workspaceId: "b", userId: "ownerA", role: "member", createdAt: new Date() } });
    expect(await turnOn("ownerA", "a")).toEqual(OK);
  });

  it("does not count another club's workspace", async () => {
    await turnOn("ownerB", "b");
    expect(await turnOn("ownerA", "a")).toEqual(OK);
  });

  it("does not count a try-it demo copy", async () => {
    await workspace("demo-x", "Electrathon Racing", `${DEMO_SLUG_PREFIX}1-x`);
    await prisma.workspace.update({ where: { id: "demo-x" }, data: { aiEnabled: true } });
    await own("ownerA", "demo-x");
    expect(await turnOn("ownerA", "a")).toEqual(OK);
  });

  it("lets a listed address have AI on in more than one workspace", async () => {
    process.env.WORKSPACE_CREATOR_EMAILS = "ownera@example.com";
    await workspace("a2", "Org A Two");
    await own("ownerA", "a2");
    expect(await turnOn("ownerA", "a")).toEqual(OK);
    expect(await turnOn("ownerA", "a2")).toEqual(OK);
  });

  it("still lets the limit change while AI is on, and still lets it be turned off", async () => {
    await workspace("a2", "Org A Two");
    await own("ownerA", "a2");
    await turnOn("ownerA", "a");
    // Both end up on by another route (an owner joined later): changing the limit is not a new approval.
    await prisma.workspace.update({ where: { id: "a2" }, data: { aiEnabled: true } });
    expect(await turnOn("ownerA", "a2", "120")).toEqual(OK);
    expect((await prisma.workspace.findUniqueOrThrow({ where: { id: "a2" } })).aiMonthlyLimit).toBe(120);
    expect(await turnOff("ownerA", "a2")).toEqual(OK);
  });

  it("lets only one of two workspaces through when both are switched on at the same moment", async () => {
    await workspace("a2", "Org A Two");
    await own("ownerA", "a2");
    const results = await Promise.all([turnOn("ownerA", "a"), turnOn("ownerA", "a2")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect([await aiOn("a"), await aiOn("a2")].filter(Boolean)).toHaveLength(1);
  });

  it("refuses an officer and an owner of another workspace before any rule is read", async () => {
    expect(await turnOn("officerA", "a")).toEqual({ ok: false, error: "Only owners can change this, and your role here is Officer now." });
    expect(await turnOn("ownerB", "a")).toEqual({ ok: false, error: expect.any(String) });
    expect(await aiOn("a")).toBe(false);
  });
});

describe("starting over", () => {
  const someone = { id: "ownerA", email: "ownerA@example.com" };

  it("waits after three deleted workspaces in a week, and still lets one of them be restored", async () => {
    for (let i = 0; i < MAX_DELETED_WORKSPACES; i++) {
      expect(await createRefusal(someone)).toBeNull();
      await workspace(`gone${i}`, `Gone ${i}`);
      await own("ownerA", `gone${i}`);
      await prisma.workspace.update({ where: { id: `gone${i}` }, data: { deletedAt: new Date() } });
    }
    expect(await createRefusal(someone)).toBe(DELETED_LIMIT_MESSAGE);
    expect(await createRefusal(someone, { restoring: true })).toBeNull();
  });

  it("refuses an account that was deleted while another browser was still signed in", async () => {
    await prisma.user.update({ where: { id: "ownerA" }, data: { email: "deleted-1@deleted.coppice.invalid" } });
    expect(await createRefusal(someone)).toBe(ACCOUNT_DELETED);
  });
});
