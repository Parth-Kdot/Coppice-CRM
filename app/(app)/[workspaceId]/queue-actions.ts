"use server";

import { AuthzError, requireMembership } from "@/lib/authz";
import { claimState, type ClaimState } from "@/lib/claims";
import { datesOf } from "@/lib/workspace-row";
import { notFound } from "@/lib/messages";
import { companiesInOpenPairs } from "@/lib/company-pairs";
import { getFreshLeads } from "@/lib/queue";
import { isSampleCompany } from "@/lib/import-sample";
import { freshLeadsSchema, type ActionResult } from "@/lib/validation";

// The queue's Fresh leads list: companies nobody has written to yet and nobody holds, newest
// first, 20 at a time up to 100. Loaded only when the person opens the list, so the home screen
// never pays for it. A read only; membership is checked first and the read runs in withTenant.

export type FreshRow = {
  id: string;
  name: string;
  industry: string | null;
  // The first line of the company's notes, short, so a lead from an import isn't a bare name.
  noteLine: string | null;
  claim: { state: ClaimState; holderName: string | null; until: string | null };
  // In an open look-alike pair (lib/company-pairs.ts).
  duplicate: boolean;
  // From the sample sheet (lib/import-sample.ts).
  sample: boolean;
};

const NOTE_LINE_CHARS = 90;
const firstLine = (notes: string | null): string | null => {
  const line = notes?.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (!line) return null;
  return line.length > NOTE_LINE_CHARS ? `${line.slice(0, NOTE_LINE_CHARS - 1).trimEnd()}…` : line;
};

export async function loadFreshLeads(workspaceId: string, offset: number): Promise<ActionResult<{ rows: FreshRow[]; more: boolean }>> {
  const parsed = freshLeadsSchema.safeParse({ workspaceId, offset });
  if (!parsed.success) return { ok: false, error: "Could not load fresh leads." };

  let member;
  try {
    member = await requireMembership(parsed.data.workspaceId);
  } catch (e) {
    if (e instanceof AuthzError) return notFound("Workspace");
    throw e;
  }

  const { day } = await datesOf(member.workspaceId);
  const [page, duplicates] = await Promise.all([getFreshLeads(member, parsed.data.offset, undefined, { free: true }), companiesInOpenPairs(member)]);
  return {
    ok: true,
    data: {
      more: page.more,
      rows: page.rows.map((c) => ({
        id: c.id,
        name: c.name,
        industry: c.industry,
        noteLine: firstLine(c.notes),
        duplicate: duplicates.has(c.id),
        sample: isSampleCompany(c),
        claim: {
          state: claimState(c, page.now, member.userId),
          holderName: c.claimedBy?.name ?? null,
          until: c.claimExpiresAt ? day(c.claimExpiresAt) : null,
        },
      })),
    },
  };
}
