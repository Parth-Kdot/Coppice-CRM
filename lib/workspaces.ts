import { AuthzError, checkOwner } from "@/lib/authz";
import { dbNow } from "@/lib/claims";
import { CONTACT_EMAIL } from "@/lib/contact";
import { datesIn, DAY_MS, type Dates } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { typedTheWords } from "@/lib/format";
import { WORKSPACES_SHOWN } from "@/lib/limits";
import { toRole } from "@/lib/roles";
import { aiElsewhere, createRefusal, enableAiWithinAllowance } from "@/lib/workspace-rules";

export { workspaceRow } from "@/lib/workspace-row";

// The workspaces a person belongs to, oldest membership first, up to WORKSPACES_SHOWN: for the
// header's switcher and for the assistants' list of workspaces.
export const listMyWorkspaces = (userId: string) =>
  prisma.membership.findMany({
    where: { userId, workspace: { deletedAt: null } },
    select: { role: true, workspace: { select: { id: true, name: true, mcpEnabled: true } } },
    orderBy: { createdAt: "asc" },
    take: WORKSPACES_SHOWN,
  });

// The user behind a membership row of this workspace, or null when there is no such member.
export const memberUserId = async (workspaceId: string, memberId: string) =>
  (await prisma.membership.findFirst({ where: { id: memberId, workspaceId }, select: { userId: true } }))?.userId ?? null;

// A second Join click (or a resubmit after going back) finds the invitation no longer pending. If the
// person already joined, this is the workspace they joined, so they can be taken there.
export async function workspaceAlreadyJoined(userId: string, invitationId: string): Promise<string | null> {
  const invitation = await prisma.invitation.findUnique({
    where: { id: invitationId },
    select: { workspaceId: true },
  });
  if (!invitation) return null;
  const membership = await prisma.membership.findFirst({
    where: { workspaceId: invitation.workspaceId, userId, workspace: { deletedAt: null } },
    select: { workspaceId: true },
  });
  return membership?.workspaceId ?? null;
}

// What the only owner reads where Make Officer and Leave would be, and what leaveWorkspace says if
// the page was out of date.
export const ONLY_OWNER_MESSAGE = "You're the only owner. Make someone else Owner first.";

// An invitation's expiry as Settings writes it: "Nov 14".
export const inviteExpiryLabel = (expiresAt: Date, { day }: Dates) => day(expiresAt);

// How long a claim lasts before someone else can take the company. The claim SQL
// (lib/claims.ts) reads this. Owner only; takes a userId (like checkOwner) so it can be tested directly.
export async function setClaimWindow(userId: string, workspaceId: string, days: number): Promise<void> {
  await checkOwner(userId, workspaceId);
  await prisma.workspace.update({ where: { id: workspaceId }, data: { claimWindowDays: days } });
}

// A new workspace's time zone, guessed from its creator's browser. A zone Postgres doesn't know is refused
// by the column's check; the workspace then keeps the default rather than failing to be created.
export async function setFirstTimeZone(workspaceId: string, timeZone: string): Promise<void> {
  await prisma.workspace.update({ where: { id: workspaceId }, data: { timeZone } }).catch((e) => console.warn("[workspaces] kept the default time zone", timeZone, e instanceof Error ? e.name : ""));
}

// The workspace's AI switch and its limit on AI calls per 30 days (lib/ai/run.ts). Owner only.
// Switching it on is approved at once by a rule (lib/workspace-rules.ts): it is refused, with the
// reason, when one of the workspace's owners already owns another workspace with AI on.
export async function setAiSettings(userId: string, workspaceId: string, settings: { enabled: boolean; limit: number }): Promise<void> {
  await checkOwner(userId, workspaceId);
  if (settings.enabled) return enableAiWithinAllowance(userId, workspaceId, settings.limit);
  await prisma.workspace.update({ where: { id: workspaceId }, data: { aiEnabled: settings.enabled, aiMonthlyLimit: settings.limit } });
}

// The workspace's switch for outside AI assistants (the MCP server, lib/mcp). Off by default;
// while off, every tool refuses this workspace. Owner only.
export async function setMcpEnabled(userId: string, workspaceId: string, enabled: boolean): Promise<void> {
  await checkOwner(userId, workspaceId);
  await prisma.workspace.update({ where: { id: workspaceId }, data: { mcpEnabled: enabled } });
}

// Settings > Workspace: rename (owner only). The name is already trimmed and checked
// (renameWorkspaceSchema in lib/validation).
export async function renameWorkspace(userId: string, workspaceId: string, name: string): Promise<void> {
  await checkOwner(userId, workspaceId);
  await prisma.workspace.update({ where: { id: workspaceId }, data: { name } });
}

export const DELETE_NAME_MISMATCH = "That isn't the workspace's name. Type it to delete the workspace.";

// How long an owner can restore a workspace after deleting it. Then the daily cron removes it for good.
export const RESTORE_DAYS = 7;
const restorableSince = (now: Date) => new Date(now.getTime() - RESTORE_DAYS * DAY_MS);

// Settings > Workspace > Danger zone: delete the workspace (owner only), once the owner has typed its
// name. The row is only marked: from then on nobody can open it (checkMembership), and for RESTORE_DAYS
// any of its owners can bring it back from the workspace list, so one owner alone can't destroy a club's
// history. Returns false (nothing deleted) when the typed name doesn't match.
export async function deleteWorkspace(userId: string, workspaceId: string, typedName: string): Promise<boolean> {
  await checkOwner(userId, workspaceId);
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } });
  if (!workspace || !typedTheWords(typedName, workspace.name)) return false;
  await prisma.workspace.update({ where: { id: workspaceId }, data: { deletedAt: await dbNow() } });
  return true;
}

// The workspaces this person owns that were deleted and can still be restored, latest first.
export async function listRestorable(userId: string) {
  const rows = await prisma.membership.findMany({
    where: { userId, role: { contains: "owner" }, workspace: { deletedAt: { gt: restorableSince(await dbNow()) } } },
    select: { workspace: { select: { id: true, name: true, deletedAt: true, timeZone: true } } },
    orderBy: { workspace: { deletedAt: "desc" } },
    take: WORKSPACES_SHOWN,
  });
  return rows.map(({ workspace }) => restorable(workspace));
}
function restorable({ id, name, deletedAt, timeZone }: { id: string; name: string; deletedAt: Date | null; timeZone: string }) {
  const { day } = datesIn(timeZone);
  const at = deletedAt as Date;
  return { id, name, deletedOn: day(at), until: day(new Date(at.getTime() + RESTORE_DAYS * DAY_MS)) };
}

// A deleted workspace this person was in, for the notice they get at its old address: its name, when it
// was deleted, until when an owner can restore it, and whether they are one.
export async function deletedWorkspace(userId: string, workspaceId: string) {
  const row = await prisma.membership.findFirst({
    where: { userId, workspaceId, workspace: { deletedAt: { gt: restorableSince(await dbNow()) } } },
    select: { role: true, workspace: { select: { id: true, name: true, deletedAt: true, timeZone: true } } },
  });
  return row && { ...restorable(row.workspace), isOwner: toRole(row.role) === "owner" };
}

export const RESTORE_GONE = "That workspace can't be restored any more.";

// Brings a deleted workspace back with everything in it. It counts again toward the workspaces a person
// may own, so an owner who has since started others is told to make room first; and its AI features come
// back on only if none of its owners uses them in another workspace by now (lib/workspace-rules.ts).
export async function restoreWorkspace(user: { id: string; email: string }, workspaceId: string): Promise<void> {
  const where = { userId: user.id, workspaceId, role: { contains: "owner" }, workspace: { deletedAt: { gt: restorableSince(await dbNow()) } } };
  if (!(await prisma.membership.findFirst({ where, select: { id: true } }))) throw new AuthzError(RESTORE_GONE);
  const refusal = await createRefusal(user, { restoring: true });
  if (refusal) throw new AuthzError(refusal);
  const aiTaken = (await aiElsewhere(prisma, workspaceId)) !== null;
  await prisma.workspace.update({ where: { id: workspaceId }, data: { deletedAt: null, ...(aiTaken ? { aiEnabled: false } : {}) } });
}

// The daily cron's half: what nobody restored in time goes, and everything in it with it (the workspace's
// cascades; the keep-an-owner trigger lets memberships go when their workspace goes).
export const deleteExpiredWorkspaces = (now: Date) => prisma.workspace.deleteMany({ where: { deletedAt: { lte: restorableSince(now) } } });

// The first owner: whoever has been an owner longest (membership.ownerSince, kept by a trigger). The other
// owners can't demote or remove them, so someone made Owner last week can't take a club from the
// person who runs it. To hand the club on, they make someone else Owner and then step down or leave,
// and the one who has been Owner longest after them is next.
type OwnerRow = { id: string; role: string; ownerSince: Date | null };
export function firstOwnerOf<T extends OwnerRow>(members: T[]): T | undefined {
  const since = (m: T) => m.ownerSince?.getTime() ?? Infinity;
  return members.filter((m) => toRole(m.role) === "owner").sort((a, b) => since(a) - since(b) || (a.id < b.id ? -1 : 1))[0];
}
export const firstOwnerMessage = (name: string) => {
  const first = name.split(/\s+/)[0] || name;
  return `${first} has been Owner longest, so only ${first} can step down or leave. If ${first} is no longer around, write to ${CONTACT_EMAIL}.`;
};

// For demoting or removing someone: throws when that someone is the first owner and not yourself.
export async function protectFirstOwner(actorId: string, workspaceId: string, memberId: string): Promise<void> {
  const members = await prisma.membership.findMany({
    where: { workspaceId, role: { contains: "owner" } },
    select: { id: true, role: true, ownerSince: true, userId: true, user: { select: { name: true } } },
  });
  const first = firstOwnerOf(members);
  if (first && first.id === memberId && first.userId !== actorId) throw new AuthzError(firstOwnerMessage(first.user.name));
}
