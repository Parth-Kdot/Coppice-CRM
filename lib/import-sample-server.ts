import type { Membership } from "@/lib/authz";
import { archiveCompany } from "@/lib/companies";
import { withTenant, type Tenant } from "@/lib/db";
import { LEGACY_SAMPLE_NOTE, SAMPLE_NAMES, SAMPLE_NOTE } from "@/lib/import-sample";
import type { ActionResult } from "@/lib/validation";

// The sample sheet's companies still on the board (lib/import-sample.ts): a name from the sheet
// and notes that still end with its sample marker (or, imported before that, start with the old
// one), so a real company that happens to share a name, or a sample someone has since made their
// own by rewriting its notes, is left alone.
export function liveSampleCompanies(tenant: Tenant): Promise<{ id: string }[]> {
  return withTenant(tenant, (tx) =>
    tx.company.findMany({
      where: { workspaceId: tenant.workspaceId, archivedAt: null, name: { in: [...SAMPLE_NAMES] }, OR: [{ notes: { endsWith: SAMPLE_NOTE } }, { notes: { startsWith: LEGACY_SAMPLE_NOTE } }] },
      select: { id: true },
      take: SAMPLE_NAMES.length * 4,
    }),
  );
}

// Archives the sample companies, one at a time through the same rule as the company page's
// Archive (lib/companies.ts), so a sample someone else has claimed stays for an officer exactly
// as it would on its own page. They stay in the board's Archived list and can be brought back.
export async function archiveSamples(member: Membership): Promise<ActionResult<{ archived: number; kept: number }>> {
  const found = await liveSampleCompanies(member);
  let archived = 0;
  for (const { id } of found) {
    const result = await archiveCompany(member, id);
    if (result.ok) archived += 1;
  }
  return { ok: true, data: { archived, kept: found.length - archived } };
}
