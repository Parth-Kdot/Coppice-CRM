"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failure } from "@/lib/action-failure";
import { requireMembership, requireOwner } from "@/lib/authz";
import * as claims from "@/lib/claims";
import { changeStage } from "@/lib/claims";
import * as companies from "@/lib/companies";
import type { ReplyChoice, SaveResult } from "@/lib/companies";
import { markSeparate, resolveAsDuplicate } from "@/lib/company-pairs";
import { markProspectAdded } from "@/lib/research/prospects";
import { COMPANY_ARCHIVED, notFound } from "@/lib/messages";
import { restoreRefusal, restoreVersion } from "@/lib/restore-version";
import { opensReply } from "@/lib/stages";
import {
  addContactSchema,
  archiveDuplicateSchema,
  companyRefSchema,
  contactRefSchema,
  createCompanySchema,
  duplicatePairSchema,
  logOutreachSchema,
  markReplySchema,
  moveStageSchema,
  restoreVersionSchema,
  sameCompanySchema,
  setFollowUpSchema,
  unarchiveSchema,
  updateCompanySchema,
  updateContactSchema,
  type ActionResult,
} from "@/lib/validation";
import { limitWrites } from "@/lib/write-limits";

// Every action: validate the form, check membership (every action starts with requireMembership or requireOwner), then call lib/, which runs
// inside withTenant so row-level security backs up the workspace check. Any member may do these,
// except that a company someone else holds can only be moved or archived by them or an owner, and
// only owners can force-release a claim (all enforced in lib/claims.ts).

const companyPath = (workspaceId: string, companyId: string) => `/${workspaceId}/companies/${companyId}`;
const boardPath = (workspaceId: string) => `/${workspaceId}/board`;

// After a change, the company's page, the board and the queue (the workspace home) all show
// fresh data on their next visit.
function refresh(workspaceId: string, companyId: string) {
  revalidatePath(companyPath(workspaceId, companyId));
  revalidatePath(boardPath(workspaceId));
  revalidatePath(`/${workspaceId}`);
}

// The four company boxes, optionally under a prefix ("original." holds what the form loaded).
const companyFields = (form: FormData, prefix = "") => ({
  name: form.get(`${prefix}name`),
  industry: form.get(`${prefix}industry`),
  website: form.get(`${prefix}website`),
  notes: form.get(`${prefix}notes`),
});

const contactFields = (form: FormData) => ({
  name: form.get("name"),
  email: form.get("email"),
  title: form.get("title"),
});

// Every refusal at once, one per box, so a form with two mistakes isn't fixed one save at a time.
function formErrors(issues: { message: string }[]): { ok: false; error: string; errors?: string[] } {
  const errors = [...new Set(issues.map((i) => i.message))];
  return { ok: false, error: errors[0], ...(errors.length > 1 && { errors }) };
}

// Saves a new company, or returns the look-alikes to ask about. Once saved, opens its page. Opened
// from a Prospect Scout suggestion (prospectId), the save is exactly the same; afterwards the
// suggestion is marked added, once. A stale suggestion (already added, set aside, another
// workspace's, or AI turned off since) never blocks or undoes the save.
export async function createCompany(_prev: ActionResult<SaveResult> | null, form: FormData): Promise<ActionResult<SaveResult>> {
  const parsed = createCompanySchema.safeParse({
    workspaceId: form.get("workspaceId"),
    separateFrom: form.get("separateFrom"),
    prospectId: form.get("prospectId"),
    contactName: form.get("contactName"),
    contactEmail: form.get("contactEmail"),
    ...companyFields(form),
  });
  if (!parsed.success) return formErrors(parsed.error.issues);
  const { workspaceId, separateFrom, prospectId, contactName, contactEmail, ...fields } = parsed.data;
  // A name, an email, or both; an email alone names the contact from its first part, like import.
  const contactNamed = contactName ?? contactEmail?.split("@")[0] ?? null;
  const contact = contactNamed ? { name: contactNamed, email: contactEmail, title: null } : null;

  let result: SaveResult;
  try {
    const { userId } = await requireMembership(workspaceId);
    await limitWrites(userId);
    result = await companies.createCompany({ userId, workspaceId }, fields, separateFrom, contact);
    if (result.status === "saved" && prospectId) {
      try {
        await markProspectAdded({ userId, workspaceId }, prospectId, result.companyId);
      } catch {
        // The company is saved; a suggestion that can't be marked stays as it was.
      }
    }
  } catch (e) {
    return failure(e);
  }
  if (result.status !== "saved") return { ok: true, data: result };
  if (prospectId) revalidatePath(`/${workspaceId}/prospects`);
  refresh(workspaceId, result.companyId);
  redirect(companyPath(workspaceId, result.companyId));
}

// Saves only the changed fields, or returns look-alikes or a conflict (see updateCompany in lib/).
export async function updateCompany(_prev: ActionResult<SaveResult> | null, form: FormData): Promise<ActionResult<SaveResult>> {
  const parsed = updateCompanySchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    separateFrom: form.get("separateFrom"),
    changes: companyFields(form),
    original: companyFields(form, "original."),
  });
  if (!parsed.success) {
    // The "original" values are hidden fields the page fills in, so a problem there means a
    // stale or tampered form, not a typing mistake.
    return parsed.error.issues.some((i) => i.path[0] === "original") ? { ok: false, error: "Reload the page and try again." } : formErrors(parsed.error.issues);
  }
  const { workspaceId, companyId, separateFrom, changes, original } = parsed.data;

  try {
    const { userId } = await requireMembership(workspaceId);
    await limitWrites(userId);
    const result = await companies.updateCompany({ userId, workspaceId }, companyId, { changes, original }, separateFrom);
    if (result.ok && result.data.status === "saved") refresh(workspaceId, companyId);
    return result;
  } catch (e) {
    return failure(e);
  }
}

export async function archiveCompany(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = companyRefSchema.safeParse({ workspaceId: form.get("workspaceId"), companyId: form.get("companyId") });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await companies.archiveCompany(member, companyId);
    if (result.ok) refresh(workspaceId, companyId);
    return result;
  } catch (e) {
    return failure(e);
  }
}

// Brings an archived company back and opens its page. Also used by "Unarchive it instead" when
// someone tries to add a company that was archived. From the board's Archived list, and from the
// archived company's own page (stay=board), it stays where the person is instead; the page re-renders.
export async function unarchiveCompany(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = unarchiveSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    stay: form.get("stay"),
  });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId, stay } = parsed.data;

  try {
    const { userId } = await requireMembership(workspaceId);
    const result = await companies.unarchiveCompany({ userId, workspaceId }, companyId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  if (stay === "board") return { ok: true, data: undefined };
  redirect(companyPath(workspaceId, companyId));
}

// "Same company" while editing: archive the one being edited, keep the other, and open it.
export async function archiveAsDuplicate(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = sameCompanySchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    keepId: form.get("keepId"),
  });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId, keepId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await resolveAsDuplicate(member, keepId, companyId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  redirect(companyPath(workspaceId, keepId));
}

// "Possible duplicates" on the board: these two are separate, remembered so they stop being flagged.
export async function keepSeparate(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = duplicatePairSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    otherId: form.get("otherId"),
  });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId, otherId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    await limitWrites(member.userId);
    const result = await markSeparate(member, companyId, otherId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  revalidatePath(boardPath(workspaceId));
  return { ok: true, data: undefined };
}

// "Possible duplicates" on the board: same company, so archive the one picked and stay on the
// board. Same claim rule as any archive (lib/claims.ts).
export async function archiveDuplicate(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = archiveDuplicateSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    keepId: form.get("keepId"),
    archiveId: form.get("archiveId"),
  });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, keepId, archiveId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await resolveAsDuplicate(member, keepId, archiveId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, archiveId);
  return { ok: true, data: undefined };
}

// A move into Replied, In conversation or Committed from any other stage, or into Declined from Not
// contacted or Contacted, also returns the company's latest outreach, so the page can ask which
// outreach got the reply (lib/stages.ts opensReply). A no counts as a reply.
export type MoveResult = { replyChoices: ReplyChoice[] } | undefined;

export async function moveStage(_prev: ActionResult<MoveResult> | null, form: FormData): Promise<ActionResult<MoveResult>> {
  const parsed = moveStageSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    stage: form.get("stage"),
  });
  if (!parsed.success) return { ok: false, error: "Pick a stage." };
  const { workspaceId, companyId, stage } = parsed.data;

  let replyChoices: ReplyChoice[] = [];
  try {
    const member = await requireMembership(workspaceId);
    await limitWrites(member.userId);
    const result = await changeStage(member, companyId, stage);
    if (!result.ok) return result;
    const { changed, fromStage, toStage } = result.data;
    if (changed && opensReply(fromStage, toStage)) replyChoices = await companies.replyChoices(member, companyId);
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return { ok: true, data: replyChoices.length > 0 ? { replyChoices } : undefined };
}

// "Which outreach got the reply?": marks the outreach picked (lib/claims.ts markReply).
export async function markReply(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = markReplySchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    outreachId: form.get("outreachId"),
  });
  if (!parsed.success) return { ok: false, error: "Pick the outreach that got the reply." };
  const { workspaceId, companyId, outreachId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await claims.markReply(member, companyId, outreachId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  revalidatePath(`/${workspaceId}/stats`);
  return { ok: true, data: undefined };
}

// "Not the reply": takes a mark off the outreach picked (lib/claims.ts unmarkReply).
export async function unmarkReply(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = markReplySchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    outreachId: form.get("outreachId"),
  });
  if (!parsed.success) return { ok: false, error: "That outreach wasn't found on this company." };
  const { workspaceId, companyId, outreachId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await claims.unmarkReply(member, companyId, outreachId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  revalidatePath(`/${workspaceId}/stats`);
  return { ok: true, data: undefined };
}

// ----- Claims and outreach. All the rules live in lib/claims.ts. -----

export async function claimCompany(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = companyRefSchema.safeParse({ workspaceId: form.get("workspaceId"), companyId: form.get("companyId") });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    await limitWrites(member.userId);
    const result = await claims.claimCompany(member, companyId);
    if (!result.ok) {
      // Lost the race: the company page and the queue re-render with the winner, so the strip
      // reads "Held by Priya" instead of still offering Claim under the refusal.
      revalidatePath(companyPath(workspaceId, companyId));
      revalidatePath(`/${workspaceId}`);
      return result;
    }
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return { ok: true, data: undefined };
}

export async function releaseClaim(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = companyRefSchema.safeParse({ workspaceId: form.get("workspaceId"), companyId: form.get("companyId") });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    const result = await claims.releaseClaim(member, companyId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return { ok: true, data: undefined };
}

// Owners only: checked here (requireOwner) and again inside forceRelease.
export async function forceRelease(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = companyRefSchema.safeParse({ workspaceId: form.get("workspaceId"), companyId: form.get("companyId") });
  if (!parsed.success) return notFound("Company");
  const { workspaceId, companyId } = parsed.data;

  try {
    const owner = await requireOwner(workspaceId);
    const result = await claims.forceRelease(owner, companyId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return { ok: true, data: undefined };
}

export async function logOutreach(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = logOutreachSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    channel: form.get("channel"),
    note: form.get("note"),
    followUpOn: form.get("followUpOn"),
    aiDraftId: form.get("aiDraftId"),
    templateId: form.get("templateId"),
    // A form without a key (older page, the AI assistant) still logs, just without the double-submit guard.
    clientKey: form.get("clientKey") || undefined,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, companyId, ...input } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    await limitWrites(member.userId);
    const result = await claims.logOutreach(member, companyId, input);
    if (!result.ok) {
      // Someone else holds it now, or it was closed or archived: redraw the pages that said otherwise.
      // The typed note is kept in the browser (components/ledger/kept-note.tsx).
      refresh(workspaceId, companyId);
      return result;
    }
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return { ok: true, data: undefined };
}

export async function addContact(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = addContactSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    ...contactFields(form),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, companyId, ...fields } = parsed.data;

  try {
    const { userId } = await requireMembership(workspaceId);
    await limitWrites(userId);
    const result = await companies.addContact({ userId, workspaceId }, companyId, fields);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  revalidatePath(companyPath(workspaceId, companyId));
  return { ok: true, data: undefined };
}

export async function updateContact(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = updateContactSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    contactId: form.get("contactId"),
    ...contactFields(form),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, companyId, contactId, ...parsedFields } = parsed.data;
  // Only the boxes the person changed are saved. The schema lowercases an email, so sending all three
  // would rewrite the capitals of a stored email on a title-only edit and replace its previous version.
  const changed = (key: "name" | "email" | "title") => {
    const original = form.get(`original.${key}`);
    return typeof original !== "string" || original !== form.get(key);
  };
  const fields: Partial<typeof parsedFields> = {};
  if (changed("name")) fields.name = parsedFields.name;
  if (changed("email")) fields.email = parsedFields.email;
  if (changed("title")) fields.title = parsedFields.title;

  try {
    const { userId } = await requireMembership(workspaceId);
    await limitWrites(userId);
    const result = await companies.updateContact({ userId, workspaceId }, contactId, fields);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  revalidatePath(companyPath(workspaceId, companyId));
  return { ok: true, data: undefined };
}

export async function removeContact(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = contactRefSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    contactId: form.get("contactId"),
  });
  if (!parsed.success) return notFound("Contact");
  const { workspaceId, companyId, contactId } = parsed.data;

  try {
    const { userId } = await requireMembership(workspaceId);
    const result = await companies.removeContact({ userId, workspaceId }, contactId);
    if (!result.ok) return result;
  } catch (e) {
    return failure(e);
  }
  revalidatePath(companyPath(workspaceId, companyId));
  return { ok: true, data: undefined };
}

// "Restore" under a previous version (lib/restore-version.ts). A refusal comes back as the action's
// error, which the company page shows as a margin note, and the page re-renders with the latest
// values and versions.
export async function restorePreviousVersion(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = restoreVersionSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    versionId: form.get("versionId"),
    expected: form.get("expected"),
    field: form.get("field"),
    contactId: form.get("contactId"),
  });
  if (!parsed.success) return { ok: false, error: "Reload the page and try again." };
  const { workspaceId, companyId, versionId, expected, field, contactId } = parsed.data;

  let refusal: string | null;
  try {
    const member = await requireMembership(workspaceId);
    await limitWrites(member.userId);
    const result = await restoreVersion(member, { companyId, versionId, expect: { digest: expected }, subject: { field, contactId } }, "APP");
    if (!result.ok) {
      // An archived company shows no previous versions, so redraw the page without the box.
      if (result.error === COMPANY_ARCHIVED) refresh(workspaceId, companyId);
      return result;
    }
    refusal = restoreRefusal(result.data);
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return refusal ? { ok: false, error: refusal } : { ok: true, data: undefined };
}

// Sets a company's next follow-up date, or takes it off when followUpOn is empty, and nothing else: no claim, no outreach entry (lib/claims.ts
// setFollowUp). Refused under someone else's live claim, on an archived company and on a closed one.
export async function setFollowUp(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = setFollowUpSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    companyId: form.get("companyId"),
    followUpOn: form.get("followUpOn"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, companyId, followUpOn } = parsed.data;

  try {
    const member = await requireMembership(workspaceId);
    await limitWrites(member.userId);
    const result = await claims.setFollowUp(member, companyId, followUpOn);
    if (!result.ok) {
      // The page may be showing a claim that has changed since it loaded.
      revalidatePath(companyPath(workspaceId, companyId));
      revalidatePath(`/${workspaceId}`);
      return result;
    }
  } catch (e) {
    return failure(e);
  }
  refresh(workspaceId, companyId);
  return { ok: true, data: undefined };
}
