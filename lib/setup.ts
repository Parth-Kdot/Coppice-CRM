import type { Membership } from "@/lib/authz";
import { prisma, withTenant } from "@/lib/db";
import { SETUP_COMPANIES, setupSteps, type SetupStep } from "@/lib/setup-steps";

// Whether anyone besides the owner is in, or an invitation is waiting.
export async function hasInvited(workspaceId: string, now: Date): Promise<boolean> {
  if ((await prisma.membership.count({ where: { workspaceId } })) > 1) return true;
  return (await prisma.invitation.count({ where: { workspaceId, status: "pending", expiresAt: { gt: now } } })) > 0;
}

// The setup steps an owner still has on the queue, or null once both are done. `sampleIds`: the sample
// sheet's companies still on the board, which are not the club's own.
export async function setupLeft(member: Membership, sampleIds: string[], now: Date): Promise<SetupStep[] | null> {
  const own = await withTenant(member, (tx) =>
    tx.company.findMany({ where: { workspaceId: member.workspaceId, archivedAt: null, id: { notIn: sampleIds } }, select: { id: true }, take: SETUP_COMPANIES }),
  );
  const steps = setupSteps({ companies: own.length, invited: await hasInvited(member.workspaceId, now) });
  return steps.every((s) => s.done) ? null : steps;
}
