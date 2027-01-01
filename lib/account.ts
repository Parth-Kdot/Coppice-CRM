import { randomBytes } from "node:crypto";
import { AuthzError } from "@/lib/authz";
import { releaseClaimsOf } from "@/lib/claims";
import { prisma, withTenant } from "@/lib/db";
import { isDemoEmail } from "@/lib/demo/display";
import { toRole } from "@/lib/roles";
import { DELETED_EMAIL_DOMAIN } from "@/lib/workspace-rules";

// "Delete my account": what identifies the person goes, and what their clubs recorded stays. The
// user row can't be removed, because every outreach entry and stage move points at it and the club
// keeps its history, so its name, address and picture are replaced and it can never be signed in to
// again. Signing in later with the same Google account starts a new, empty account.

export const FORMER_MEMBER = "Former member";
export const DELETE_ACCOUNT_WORD = "delete my account";

// The workspaces this person is the only owner of: the ones in use, which keep the account from being
// deleted, and the ones already deleted that only they could restore, which go for good with it.
async function onlyOwnerOf(userId: string, deletedAt: null | { not: null }) {
  const mine = await prisma.membership.findMany({
    where: { userId, workspace: { deletedAt } },
    select: { role: true, workspace: { select: { id: true, name: true, memberships: { select: { userId: true, role: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  return mine
    .filter((m) => toRole(m.role) === "owner" && !m.workspace.memberships.some((o) => o.userId !== userId && toRole(o.role) === "owner"))
    .map((m) => m.workspace);
}
export const soleOwnerOf = async (userId: string) => (await onlyOwnerOf(userId, null)).map((w) => w.name);

export function soleOwnerMessage(names: string[]): string {
  const list = names.map((name) => `“${name}”`).join(names.length === 2 ? " and " : ", ");
  return `You're the only owner of ${list}. Make someone else Owner there, or delete the workspace, then delete your account.`;
}

// Throws an AuthzError, with the reason, when the account can't go yet.
export async function deleteAccount(user: { id: string; email: string }): Promise<void> {
  if (isDemoEmail(user.email)) throw new AuthzError("This is a demo account. It is deleted by itself.");
  const sole = await soleOwnerOf(user.id);
  if (sole.length > 0) throw new AuthzError(soleOwnerMessage(sole));

  // Their claims are freed and their private rows (Ask Coppice conversations, setup progress) are
  // deleted while they are still a member, since row-level security shows those rows to nobody else.
  const memberships = await prisma.membership.findMany({ where: { userId: user.id }, select: { workspaceId: true } });
  for (const { workspaceId } of memberships) {
    const me = { userId: user.id, workspaceId };
    await releaseClaimsOf(me, user.id);
    await withTenant(me, async (tx) => {
      await tx.copilotThread.deleteMany({ where: { workspaceId, userId: user.id } });
      await tx.onboardingProgress.deleteMany({ where: { workspaceId, userId: user.id } });
    });
  }

  // The rest together. If they became an only owner in the meantime, the keep-an-owner trigger
  // refuses the membership deletes and all of it is undone.
  const where = { userId: user.id };
  const waiting = (await onlyOwnerOf(user.id, { not: null })).map((w) => w.id);
  await prisma.$transaction([
    prisma.workspace.deleteMany({ where: { id: { in: waiting }, deletedAt: { not: null } } }),
    prisma.membership.deleteMany({ where }),
    prisma.invitation.deleteMany({ where: { email: { equals: user.email, mode: "insensitive" } } }),
    prisma.oauthAccessToken.deleteMany({ where }),
    prisma.oauthRefreshToken.deleteMany({ where }),
    prisma.oauthConsent.deleteMany({ where }),
    prisma.account.deleteMany({ where }),
    prisma.session.deleteMany({ where }),
    prisma.mcpRateLimit.deleteMany({ where }),
    prisma.user.update({
      where: { id: user.id },
      data: { name: FORMER_MEMBER, email: `deleted-${randomBytes(12).toString("hex")}${DELETED_EMAIL_DOMAIN}`, emailVerified: false, image: null },
    }),
  ]);
}
