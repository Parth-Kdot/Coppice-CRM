"use server";

import { revalidatePath } from "next/cache";
import { failure } from "@/lib/action-failure";
import { requireMembership, requireOwner } from "@/lib/authz";
import * as prospects from "@/lib/research/prospects";
import * as scout from "@/lib/research/scout";
import type { ScoutResult } from "@/lib/research/scout";
import { setProspectAsideSchema, startScoutSchema, type ActionResult } from "@/lib/validation";

// The Find prospects page's buttons. Only owners start a run (it fetches outside pages and spends
// the workspace's shared AI quota): checked here, again in lib/research/scout.ts, and by the
// database, where only owners may write runs and their pages. Any member sets a suggestion aside
// or brings it back; adding one as a company goes through the normal Add form.

const prospectsPath = (workspaceId: string) => `/${workspaceId}/prospects`;

export async function startScout(_prev: ActionResult<ScoutResult> | null, form: FormData): Promise<ActionResult<ScoutResult>> {
  const parsed = startScoutSchema.safeParse({ workspaceId: form.get("workspaceId"), sourceIds: form.getAll("sourceId") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, sourceIds } = parsed.data;

  let result: ActionResult<ScoutResult>;
  try {
    const owner = await requireOwner(workspaceId);
    result = await scout.startScout(owner, sourceIds);
  } catch (e) {
    return failure(e);
  }
  revalidatePath(prospectsPath(workspaceId));
  return result;
}

export async function setProspectAside(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = setProspectAsideSchema.safeParse({ workspaceId: form.get("workspaceId"), prospectId: form.get("prospectId"), aside: form.get("aside") });
  if (!parsed.success) return { ok: false, error: "That suggestion isn't on the list any more. Reload the page." };
  const { workspaceId, prospectId, aside } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await prospects.setProspectAside(member, prospectId, aside);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  revalidatePath(prospectsPath(workspaceId));
  return { ok: true, data: undefined };
}
