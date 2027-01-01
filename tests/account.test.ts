import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "@/app/(app)/workspaces/account-actions";
import { prisma, withTenant } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo/display";
import { form, redirectTo } from "./helpers/form";
import { asUser, signedOut } from "./helpers/next-request";
import { invite, resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));

const A = (userId: string) => ({ userId, workspaceId: "a" });
const remove = (userId: string, confirm = "delete my account") => asUser(userId, () => deleteAccount(null, form({ confirm }))).catch((e) => e);

beforeEach(resetAndSeed);
afterAll(() => prisma.$disconnect());

describe("Delete my account", () => {
  it("takes the person out and keeps the club's history under Former member", async () => {
    await withTenant(A("officerA"), async (tx) => {
      const company = await tx.company.create({
        data: { workspaceId: "a", name: "Acme", nameKey: "acme", claimedById: "officerA", claimExpiresAt: new Date(Date.now() + 1e9) },
      });
      await tx.outreach.create({ data: { workspaceId: "a", companyId: company.id, senderId: "officerA", note: "Called them" } });
      await tx.copilotThread.create({ data: { workspaceId: "a", userId: "officerA" } });
    });
    await prisma.account.create({ data: { id: "acc", accountId: "google-1", providerId: "google", userId: "officerA", accessToken: "secret" } });
    await invite({ id: "inv", email: "OfficerA@example.com" });

    expect(await remove("officerA", " Delete My Account ")).toEqual(redirectTo("/signin?deleted=1"));

    const gone = await prisma.user.findUniqueOrThrow({ where: { id: "officerA" } });
    expect(gone).toMatchObject({ name: "Former member", emailVerified: false, image: null });
    expect(gone.email).toMatch(/^deleted-[0-9a-f]{24}@deleted\.coppice\.invalid$/);
    const where = { userId: "officerA" };
    expect(await prisma.membership.count({ where })).toBe(0);
    expect(await prisma.session.count({ where })).toBe(0);
    expect(await prisma.account.count({ where })).toBe(0);
    expect(await prisma.invitation.count({ where: { id: "inv" } })).toBe(0);
    await withTenant(A("ownerA"), async (tx) => {
      expect(await tx.company.findFirstOrThrow()).toMatchObject({ name: "Acme", claimedById: null, claimExpiresAt: null });
      expect(await tx.outreach.findFirstOrThrow({ include: { sender: true } })).toMatchObject({ note: "Called them", sender: { name: "Former member" } });
    });
    // Nobody can read a private conversation back, so look past row-level security by rejoining.
    await prisma.membership.create({ data: { id: "again", workspaceId: "a", userId: "officerA", role: "member", createdAt: new Date() } });
    await withTenant(A("officerA"), async (tx) => {
      expect(await tx.copilotThread.count()).toBe(0);
      expect(await tx.onboardingProgress.count()).toBe(0);
    });
  });

  it("refuses the only owner, names the workspace, and changes nothing", async () => {
    expect(await remove("ownerA")).toEqual({
      ok: false,
      error: "You're the only owner of “Org A”. Make someone else Owner there, or delete the workspace, then delete your account.",
    });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: "ownerA" } })).toMatchObject({ name: "ownerA", email: "ownera@example.com" });
    expect(await prisma.membership.count({ where: { userId: "ownerA" } })).toBe(1);
  });

  it("lets an owner go once there is another owner", async () => {
    await prisma.membership.update({ where: { id: "m-officerA" }, data: { role: "owner" } });
    expect(await remove("ownerA")).toEqual(redirectTo("/signin?deleted=1"));
    expect(await prisma.membership.count({ where: { workspaceId: "a" } })).toBe(1);
  });

  it("keeps one owner when both owners delete their accounts at the same moment", async () => {
    await prisma.membership.update({ where: { id: "m-officerA" }, data: { role: "owner" } });
    await Promise.all([remove("ownerA"), remove("officerA")]);
    expect(await prisma.membership.count({ where: { workspaceId: "a", role: "owner" } })).toBe(1);
  });

  it("needs the words, a session, and a real account", async () => {
    expect(await remove("officerA", "delete")).toMatchObject({ ok: false, error: "Type “delete my account” to confirm." });
    await expect(signedOut(() => deleteAccount(null, form({ confirm: "delete my account" })))).rejects.toEqual(redirectTo("/signin"));
    await prisma.user.update({ where: { id: "officerA" }, data: { email: `visitor-x${DEMO_EMAIL_DOMAIN}` } });
    expect(await remove("officerA")).toMatchObject({ ok: false, error: expect.stringContaining("demo") });
    expect(await prisma.membership.count({ where: { userId: "officerA" } })).toBe(1);
  });
});
