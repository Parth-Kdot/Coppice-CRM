import type { Membership } from "@/lib/authz";
import { prisma, withTenant } from "@/lib/db";
import { SETUP_COMPANIES, setupSteps, type SetupStep } from "@/lib/setup-steps";

// Whether anyone besides the owner is in, or an invitation is waiting.
export async function hasInvited(workspaceId: string, now: Date): Promise<boolean> {
  if ((await prisma.membership.count({ where: { workspaceId } })) > 1) return true;
  return (await prisma.invitation.count({ where: { workspaceId, status: "pending", expiresAt: { gt: now } } })) > 0;
}

// The newest invitation still waiting, for the strip's "not joined yet" line.
export type WaitingInvite = { email: string; role: string | null; expiresAt: Date };

// The setup steps an owner still has on the queue, or null once they are all done: someone has joined,
// and not only been invited. `sampleIds`: the sample sheet's companies still on the board, which are not
// the club's own.
export async function setupLeft(member: Membership, sampleIds: string[], now: Date): Promise<{ steps: SetupStep[]; waiting: WaitingInvite | null } | null> {
  const { workspaceId } = member;
  const [own, members] = await Promise.all([
    withTenant(member, (tx) => tx.company.findMany({ where: { workspaceId, archivedAt: null, id: { notIn: sampleIds } }, select: { id: true }, take: SETUP_COMPANIES })),
    prisma.membership.count({ where: { workspaceId } }),
  ]);
  const joined = members > 1;
  const waiting = joined
    ? null
    : await prisma.invitation.findFirst({ where: { workspaceId, status: "pending", expiresAt: { gt: now } }, select: { email: true, role: true, expiresAt: true }, orderBy: { createdAt: "desc" } });
  const steps = setupSteps({ companies: own.length, samples: sampleIds.length, invited: joined, waiting: waiting?.email ?? null });
  return steps.every((s) => s.done) ? null : { steps, waiting };
}
