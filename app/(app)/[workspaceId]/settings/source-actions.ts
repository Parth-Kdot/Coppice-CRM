"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/authz";
import { notFound } from "@/lib/messages";
import * as sources from "@/lib/research/sources";
import { addResearchSourceSchema, renameResearchSourceSchema, researchSourceRefSchema, setResearchSourceLaneSchema, type ActionResult } from "@/lib/validation";
import { limitWrites } from "@/lib/write-limits";
import { refused } from "./refused";

// Approved research sources (Settings). Owner only: checked here, again in lib/research/sources.ts,
// and by the database's row-level security.

const settingsPath = (workspaceId: string) => `/${workspaceId}/settings`;

export async function addResearchSource(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = addResearchSourceSchema.safeParse({ workspaceId: form.get("workspaceId"), url: form.get("url"), label: form.get("label"), lane: form.get("lane") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, url, label, lane } = parsed.data;

  try {
    const owner = await requireOwner(workspaceId);
    await limitWrites(owner.userId);
    const result = await sources.addSource(owner, url, label, lane);
    if (!result.ok) return result;
  } catch (e) {
    return refused(e, "addResearchSource", workspaceId);
  }
  revalidatePath(settingsPath(workspaceId));
  return { ok: true, data: undefined };
}

export async function renameResearchSource(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = renameResearchSourceSchema.safeParse({ workspaceId: form.get("workspaceId"), sourceId: form.get("sourceId"), label: form.get("label") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, sourceId, label } = parsed.data;

  try {
    const owner = await requireOwner(workspaceId);
    const result = await sources.renameSource(owner, sourceId, label);
    if (!result.ok) return result;
  } catch (e) {
    return refused(e, "renameResearchSource", workspaceId);
  }
  revalidatePath(settingsPath(workspaceId));
  return { ok: true, data: undefined };
}

// "Use for": research briefs only, or a Prospect Scout lane.
export async function setResearchSourceLane(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = setResearchSourceLaneSchema.safeParse({ workspaceId: form.get("workspaceId"), sourceId: form.get("sourceId"), lane: form.get("lane") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, sourceId, lane } = parsed.data;

  try {
    const owner = await requireOwner(workspaceId);
    const result = await sources.setSourceLane(owner, sourceId, lane);
    if (!result.ok) return result;
  } catch (e) {
    return refused(e, "setResearchSourceLane", workspaceId);
  }
  revalidatePath(settingsPath(workspaceId));
  revalidatePath(`/${workspaceId}/prospects`);
  return { ok: true, data: undefined };
}

export async function archiveResearchSource(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = researchSourceRefSchema.safeParse({ workspaceId: form.get("workspaceId"), sourceId: form.get("sourceId") });
  if (!parsed.success) return notFound("Source");
  const { workspaceId, sourceId } = parsed.data;

  try {
    const owner = await requireOwner(workspaceId);
    const result = await sources.archiveSource(owner, sourceId);
    if (!result.ok) return result;
  } catch (e) {
    return refused(e, "archiveResearchSource", workspaceId);
  }
  revalidatePath(settingsPath(workspaceId));
  return { ok: true, data: undefined };
}
