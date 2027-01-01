"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { failure } from "@/lib/action-failure";
import { AuthzError, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/messages";
import { createWorkspaceSchema, invitationIdSchema, workspaceIdSchema, type ActionResult } from "@/lib/validation";
import { OWNED_LIMIT_MESSAGE, createRefusal, undoCreateOverLimit } from "@/lib/workspace-rules";
import { restoreWorkspace as restoreWorkspaceRow, setFirstTimeZone, workspaceAlreadyJoined } from "@/lib/workspaces";
import { limitWrites } from "@/lib/write-limits";

export async function createWorkspace(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = createWorkspaceSchema.safeParse({ name: form.get("name"), timeZone: form.get("timeZone") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  // Said in our own words first; Better Auth checks the same rule again below.
  const refusal = await createRefusal(user);
  if (refusal) return { ok: false, error: refusal };

  let workspaceId: string;
  try {
    await limitWrites(user.id);
    // Better Auth checks allowUserToCreateOrganization (lib/workspace-rules.ts) and makes the creator the owner.
    // The slug is required by Better Auth but unused: we always look workspaces up by id.
    const workspace = await auth.api.createOrganization({
      body: { name: parsed.data.name, slug: randomUUID() },
      headers: await headers(),
    }).catch(async (e) => {
      // Another create finished in between, so Better Auth's check refused this one: say why in our words.
      const late = await createRefusal(user);
      if (late) throw new AuthzError(late);
      throw e;
    });
    workspaceId = workspace.id;
    // Two creates at the same moment can both pass the check above; the extra one is undone.
    if (await undoCreateOverLimit(user, workspaceId)) return { ok: false, error: OWNED_LIMIT_MESSAGE };
    // A new workspace has no dates yet, so its zone is set without converting any (changeTimeZone).
    const { timeZone } = parsed.data;
    if (timeZone) await setFirstTimeZone(workspaceId, timeZone);
  } catch (e) {
    return failure(e);
  }
  redirect(`/${workspaceId}`);
}

// "Restore" beside a deleted workspace. The workspace is closed, so this checks the person (requireUser) and
// then that they own it, inside restoreWorkspaceRow, where every other action calls requireOwner.
export async function restoreWorkspace(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = workspaceIdSchema.safeParse(form.get("workspaceId"));
  if (!parsed.success) return notFound("Workspace");
  try {
    await limitWrites(user.id);
    await restoreWorkspaceRow(user, parsed.data);
  } catch (e) {
    return failure(e, "restoreWorkspace");
  }
  redirect(`/${parsed.data}?restored=1`);
}

export async function acceptInvitation(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = invitationIdSchema.safeParse(form.get("invitationId"));
  if (!parsed.success) return notFound("Invitation");

  let workspaceId: string;
  try {
    // An invitation outlives its workspace by a few days when the workspace was deleted.
    const open = await prisma.invitation.findFirst({ where: { id: parsed.data, workspace: { deletedAt: null } }, select: { id: true } });
    if (!open) return notFound("Invitation");
    // Better Auth refuses unless the invitation's email matches the signed-in, verified email.
    const result = await auth.api.acceptInvitation({
      body: { invitationId: parsed.data },
      headers: await headers(),
    });
    // Better Auth results use its own field name (organizationId), even though our column is workspaceId.
    workspaceId = result.member.organizationId;
  } catch (e) {
    // A second Join click (or a resubmit after going back) is refused because the invitation
    // is no longer pending. If you already joined, just take you there instead of erroring.
    const joined = await workspaceAlreadyJoined(user.id, parsed.data);
    if (!joined) return failure(e);
    workspaceId = joined;
  }
  redirect(`/${workspaceId}`);
}
