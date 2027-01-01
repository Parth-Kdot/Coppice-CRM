import { AuthzError } from "@/lib/authz";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN, DEMO_SLUG_PREFIX } from "@/lib/demo/create";

// Who may create a workspace, and which workspaces may turn Coppice's AI on. Both rules are read
// from memberships as they stand now, so they follow whoever runs a club today.
//
//   Creating   Any signed-in person may own up to MAX_OWNED_WORKSPACES workspaces.
//   AI         The switch works at once, unless one of the workspace's owners already owns
//              another workspace with AI on. The AI call limit is per workspace, so this is what
//              stops one person from collecting several allowances.
//
// Addresses in WORKSPACE_CREATOR_EMAILS skip both rules: the person running Coppice lists
// themselves, and anyone they want to make an exception for.

export const MAX_OWNED_WORKSPACES = 2;

export const OWNED_LIMIT_MESSAGE = `You already own ${MAX_OWNED_WORKSPACES} workspaces. To start another, delete one or step down as its Owner first.`;
// Deleted workspaces are kept for a week (lib/workspaces.ts), so this is per week.
export const MAX_DELETED_WORKSPACES = 3;
export const DELETED_LIMIT_MESSAGE = `You've deleted ${MAX_DELETED_WORKSPACES} workspaces in the last week. Restore one of them, or start a new one when the oldest is gone for good.`;
export const DELETED_EMAIL_DOMAIN = "@deleted.coppice.invalid";
export const ACCOUNT_DELETED = "This account was deleted. Sign in again to start a new one.";
export const DEMO_CANNOT_CREATE = "The demo can't create workspaces. Sign in with Google to start your own.";
export const AI_TAKEN_BY_YOU = (name: string) => `AI is already on in ${name}, which you own. Each person can own one workspace with AI on, so turn it off there first.`;
export const AI_TAKEN_BY_COOWNER = "Another owner of this workspace already owns a workspace with AI on. Each person can own one workspace with AI on.";

export function isListedCreator(email: string): boolean {
  const allowed = (process.env.WORKSPACE_CREATOR_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

// How many workspaces this person owns now. One they deleted doesn't count while it waits to be restored.
export const ownedWorkspaceCount = (userId: string) => prisma.membership.count({ where: { userId, role: "owner", workspace: { deletedAt: null } } });

// Why this person may not create one more workspace, or null when they may. A try-it visitor
// (lib/demo/create.ts) never may. A deleted workspace takes its AI limits with it, so someone who keeps
// deleting and starting over waits; restoring one of those is always fine (`restoring`).
export async function createRefusal(user: { id: string; email: string }, { restoring = false } = {}): Promise<string | null> {
  if (isListedCreator(user.email)) return null;
  if (user.email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN)) return DEMO_CANNOT_CREATE;
  // Another browser's session can outlive a deleted account by a few minutes (lib/auth.ts), so this asks the row.
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { email: true } });
  if (row?.email.endsWith(DELETED_EMAIL_DOMAIN)) return ACCOUNT_DELETED;
  if (!restoring) {
    const deleted = await prisma.membership.count({ where: { userId: user.id, role: "owner", workspace: { deletedAt: { not: null } } } });
    if (deleted >= MAX_DELETED_WORKSPACES) return DELETED_LIMIT_MESSAGE;
  }
  return (await ownedWorkspaceCount(user.id)) < MAX_OWNED_WORKSPACES ? null : OWNED_LIMIT_MESSAGE;
}

// The check above and Better Auth's create don't share a transaction, so two creates sent at the
// same moment can both pass it. Run after a create: when the person now owns more than
// MAX_OWNED_WORKSPACES, the newest ones over the limit are deleted again (they are still empty),
// and this says whether `workspaceId` was one of them. The oldest ones always stay, so of two
// racing creates exactly the extra one is undone.
export async function undoCreateOverLimit(user: { id: string; email: string }, workspaceId: string): Promise<boolean> {
  if (isListedCreator(user.email)) return false;
  const owned = await prisma.membership.findMany({
    where: { userId: user.id, role: "owner", workspace: { deletedAt: null } },
    select: { workspaceId: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (owned.slice(0, MAX_OWNED_WORKSPACES).some((m) => m.workspaceId === workspaceId)) return false;
  await prisma.workspace.deleteMany({ where: { id: workspaceId } });
  return true;
}

export const canCreateWorkspace = async (user: { id: string; email: string }) => (await createRefusal(user)) === null;

// Another workspace with AI on that one of this workspace's owners owns too, or null.
export const aiElsewhere = (tx: Prisma.TransactionClient, workspaceId: string) =>
  tx.workspace.findFirst({
    where: {
      id: { not: workspaceId },
      aiEnabled: true,
      deletedAt: null,
      // The try-it copies have AI on and scripted answers; they are nobody's allowance.
      NOT: { slug: { startsWith: DEMO_SLUG_PREFIX } },
      memberships: { some: { role: "owner", user: { memberships: { some: { workspaceId, role: "owner" } } } } },
    },
    select: { name: true, memberships: { where: { role: "owner" }, select: { userId: true } } },
  });

// Turns the workspace's AI on, or refuses with an AuthzError that says why. The caller has checked
// that `userId` owns the workspace. The check and the write share one serializable transaction, so
// two owners switching AI on in two workspaces at the same moment cannot both pass: the database
// fails one of them, and it is tried again against what the other wrote.
export async function enableAiWithinAllowance(userId: string, workspaceId: string, limit: number): Promise<void> {
  const actor = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const exempt = isListedCreator(actor.email);

  for (let attempt = 0; ; attempt++) {
    try {
      await prisma.$transaction(
        async (tx) => {
          const current = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { aiEnabled: true } });
          // Already on: only the limit changes, and nothing needs checking.
          if (!current.aiEnabled && !exempt) {
            const other = await aiElsewhere(tx, workspaceId);
            // The other workspace is named only to someone who owns it too.
            if (other) throw new AuthzError(other.memberships.some((m) => m.userId === userId) ? AI_TAKEN_BY_YOU(other.name) : AI_TAKEN_BY_COOWNER);
          }
          await tx.workspace.update({ where: { id: workspaceId }, data: { aiEnabled: true, aiMonthlyLimit: limit } });
        },
        { isolationLevel: "Serializable" },
      );
      return;
    } catch (e) {
      // P2034: the database saw this race with another transaction. Twice more, then give up.
      if ((e as { code?: unknown }).code === "P2034" && attempt < 2) continue;
      throw e;
    }
  }
}
