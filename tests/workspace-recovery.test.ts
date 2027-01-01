import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { changeMemberRole, deleteWorkspace, leaveWorkspace, removeMember } from "@/app/(app)/[workspaceId]/settings/actions";
import { deleteAccount } from "@/app/(app)/workspaces/account-actions";
import { acceptInvitation, createWorkspace, restoreWorkspace } from "@/app/(app)/workspaces/actions";
import { checkMembership, requireMembershipOr404 } from "@/lib/authz";
import { dbNow } from "@/lib/claims";
import { dailyCleanup } from "@/lib/cleanup";
import { createCompany } from "@/lib/companies";
import { DAY_MS } from "@/lib/dates";
import { prisma, withTenant } from "@/lib/db";
import { OWNED_LIMIT_MESSAGE } from "@/lib/workspace-rules";
import { DELETE_NAME_MISMATCH, deletedWorkspace, firstOwnerMessage, listMyWorkspaces, listRestorable, RESTORE_DAYS, RESTORE_GONE, setAiSettings } from "@/lib/workspaces";
import { form, redirectTo } from "./helpers/form";
import { asUser } from "./helpers/next-request";
import { invite, resetAndSeed, roleOf } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const OK = { ok: true, data: undefined };
const run = (who: string, action: () => Promise<unknown>) => asUser(who, action).catch((e) => e);
const remove = (who = "ownerA") => run(who, () => deleteWorkspace(null, form({ workspaceId: "a", confirmName: "Org A" })));
const restore = (who = "ownerA") => run(who, () => restoreWorkspace(null, form({ workspaceId: "a" })));
const create = (who: string, name: string) => run(who, () => createWorkspace(null, form({ name })));
const age = async (days: number) => prisma.workspace.update({ where: { id: "a" }, data: { deletedAt: new Date((await dbNow()).getTime() - days * DAY_MS) } });
const change = (who: string, memberId: string, role: string) => run(who, () => changeMemberRole(null, form({ workspaceId: "a", memberId, role })));

beforeEach(resetAndSeed);
afterAll(() => prisma.$disconnect());

describe("a deleted workspace", () => {
  it("comes back with everything in it when an owner restores it", async () => {
    const made = await createCompany({ userId: "ownerA", workspaceId: "a" }, { name: "Acme" });
    expect(made.status).toBe("saved");
    await remove();
    expect(await listMyWorkspaces("ownerA")).toEqual([]);
    expect(await listRestorable("ownerA")).toMatchObject([{ id: "a", name: "Org A" }]);

    expect(await restore()).toEqual(redirectTo("/a?restored=1"));
    expect(await listRestorable("ownerA")).toEqual([]);
    expect(await checkMembership("officerA", "a")).toMatchObject({ role: "member" });
    expect(await withTenant({ userId: "ownerA", workspaceId: "a" }, (tx) => tx.company.count())).toBe(1);
  });

  it("can be restored by its owners only, and is offered to nobody else", async () => {
    await remove();
    for (const who of ["officerA", "ownerB"]) {
      expect(await listRestorable(who)).toEqual([]);
      expect(await restore(who)).toEqual({ ok: false, error: RESTORE_GONE });
    }
    await expect(checkMembership("ownerA", "a")).rejects.toThrow();
  });

  it("sends whoever was in it to the workspace list, which says what happened, and a stranger to the 404", async () => {
    await remove();
    const open = (who: string) => run(who, () => requireMembershipOr404("a"));
    for (const who of ["ownerA", "officerA"]) expect(await open(who)).toEqual(redirectTo("/workspaces?deleted=a"));
    expect(await open("ownerB")).toMatchObject({ digest: expect.stringContaining("404") });
    expect(await deletedWorkspace("ownerA", "a")).toMatchObject({ name: "Org A", isOwner: true });
    expect(await deletedWorkspace("officerA", "a")).toMatchObject({ isOwner: false });
    expect(await deletedWorkspace("ownerB", "a")).toBeNull();
  });

  it("is deleted by its name in any capitals, and by nothing else", async () => {
    const type = (confirmName: string) => run("ownerA", () => deleteWorkspace(null, form({ workspaceId: "a", confirmName })));
    expect(await type("Org B")).toEqual({ ok: false, error: DELETE_NAME_MISMATCH });
    expect(await type("  org a ")).toEqual(redirectTo("/workspaces?list=1"));
  });

  it("is gone for good after seven days", async () => {
    await remove();
    await age(RESTORE_DAYS - 0.1);
    expect(await dailyCleanup()).toBe(true);
    expect(await prisma.workspace.count({ where: { id: "a" } })).toBe(1);
    await age(RESTORE_DAYS + 0.1);
    expect(await listRestorable("ownerA")).toEqual([]);
    expect(await restore()).toEqual({ ok: false, error: RESTORE_GONE });
    expect(await dailyCleanup()).toBe(true);
    expect(await prisma.workspace.findMany({ select: { id: true } })).toEqual([{ id: "b" }]);
    expect(await prisma.membership.count({ where: { workspaceId: "a" } })).toBe(0);
  });

  it("can't be joined with an invitation sent before", async () => {
    await invite({ id: "inv", email: "ownerb@example.com" });
    await remove();
    expect(await run("ownerB", () => acceptInvitation(null, form({ invitationId: "inv" })))).toMatchObject({ ok: false });
    expect(await prisma.membership.count({ where: { workspaceId: "a" } })).toBe(2);
  });

  it("frees its place in the two a person may own, and needs one to come back", async () => {
    await create("ownerA", "Second");
    expect(await create("ownerA", "Third")).toEqual({ ok: false, error: OWNED_LIMIT_MESSAGE });
    await remove();
    await create("ownerA", "Third");
    expect(await restore()).toEqual({ ok: false, error: OWNED_LIMIT_MESSAGE });
    expect(await listRestorable("ownerA")).toHaveLength(1);
  });

  it("comes back with AI off when its owner has AI on somewhere else by then", async () => {
    await setAiSettings("ownerA", "a", { enabled: true, limit: 50 });
    await remove();
    await create("ownerA", "Second");
    const second = (await listMyWorkspaces("ownerA"))[0].workspace.id;
    await setAiSettings("ownerA", second, { enabled: true, limit: 50 });
    await restore();
    expect(await prisma.workspace.findUniqueOrThrow({ where: { id: "a" } })).toMatchObject({ aiEnabled: false, deletedAt: null });
  });

  it("goes at once, and doesn't stand in the way, when its only owner deletes their account", async () => {
    await remove();
    expect(await run("ownerA", () => deleteAccount(null, form({ confirm: "delete my account" })))).toEqual(redirectTo("/signin?deleted=1"));
    expect(await prisma.workspace.count({ where: { id: "a" } })).toBe(0);
  });
});

describe("the first owner", () => {
  const REFUSED = { ok: false, error: firstOwnerMessage("ownerA") };
  beforeEach(async () => void (await change("ownerA", "m-officerA", "owner")));

  it("can't be demoted or removed by an owner made later, who can be by them", async () => {
    expect(await change("officerA", "m-ownerA", "member")).toEqual(REFUSED);
    expect(await run("officerA", () => removeMember(null, form({ workspaceId: "a", memberId: "m-ownerA" })))).toEqual(REFUSED);
    expect(await roleOf("m-ownerA")).toBe("owner");
    expect(await change("ownerA", "m-officerA", "member")).toEqual(OK);
  });

  it("hands the club on by stepping down, and coming back as an owner doesn't take it back", async () => {
    expect(await change("ownerA", "m-ownerA", "member")).toEqual(OK);
    expect(await change("officerA", "m-ownerA", "owner")).toEqual(OK);
    // ownerA joined no later than officerA, but has been Owner for less time now.
    expect(await change("ownerA", "m-officerA", "member")).toEqual({ ok: false, error: firstOwnerMessage("officerA") });
    expect(await change("officerA", "m-ownerA", "member")).toEqual(OK);
  });

  it("may leave, and the next owner is first", async () => {
    await run("ownerA", () => leaveWorkspace(null, form({ workspaceId: "a" })));
    expect(await roleOf("m-ownerA")).toBeUndefined();
    expect((await prisma.membership.findUniqueOrThrow({ where: { id: "m-officerA" } })).ownerSince).not.toBeNull();
  });

  it("is dated by the database, whatever code writes the role", async () => {
    await prisma.membership.update({ where: { id: "m-officerA" }, data: { ownerSince: new Date(0) } });
    const { ownerSince } = await prisma.membership.findUniqueOrThrow({ where: { id: "m-officerA" } });
    expect(ownerSince?.getTime()).toBeGreaterThan(Date.now() - DAY_MS);
  });
});
