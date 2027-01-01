import type { Prisma } from "@/generated/prisma/client";
import type { Membership } from "@/lib/authz";
import { claimCompanies, dbToday } from "@/lib/claims";
import { archiveCompany } from "@/lib/companies";
import { withTenant, type Tenant } from "@/lib/db";
import { runImport, type ImportResult, type RowExtras } from "@/lib/csv";
import { addDays } from "@/lib/dates";
import { LEGACY_SAMPLE_NOTE, SAMPLE_CSV, SAMPLE_NAMES, SAMPLE_NOTE, SAMPLE_UNDER_WAY } from "@/lib/import-sample";
import type { ActionResult, ImportMapping } from "@/lib/validation";
import { datesOf } from "@/lib/workspace-row";

// The sample sheet's companies still on the board (lib/import-sample.ts): a name from the sheet
// and notes that still end with its sample marker (or, imported before that, start with the old
// one), so a real company that happens to share a name, or a sample someone has since made their
// own by rewriting its notes, is left alone.
const isSample: Prisma.CompanyWhereInput = { name: { in: [...SAMPLE_NAMES] }, OR: [{ notes: { endsWith: SAMPLE_NOTE } }, { notes: { startsWith: LEGACY_SAMPLE_NOTE } }] };
export function liveSampleCompanies(tenant: Tenant): Promise<{ id: string }[]> {
  return withTenant(tenant, (tx) =>
    tx.company.findMany({
      where: { workspaceId: tenant.workspaceId, archivedAt: null, ...isSample },
      select: { id: true },
      take: SAMPLE_NAMES.length * 4,
    }),
  );
}

// Whether samples were tried here and removed: an empty workspace then doesn't offer them again.
export function samplesRemoved(tenant: Tenant): Promise<boolean> {
  return withTenant(tenant, async (tx) => (await tx.company.findFirst({ where: { workspaceId: tenant.workspaceId, archivedAt: { not: null }, ...isSample }, select: { id: true } })) !== null);
}

// Whether every company on the board came from the sample sheet.
export async function onlySamples(tenant: Tenant): Promise<boolean> {
  const samples = (await liveSampleCompanies(tenant)).map((c) => c.id);
  if (samples.length === 0) return false;
  return withTenant(tenant, async (tx) => (await tx.company.findFirst({ where: { workspaceId: tenant.workspaceId, archivedAt: null, id: { notIn: samples } }, select: { id: true } })) === null);
}

// Imports the sample sheet through the normal import, with three of its companies under way
// (SAMPLE_UNDER_WAY): their stage and dates go in with the import, and they are then claimed for the
// importer the same way the Claim button does it.
export async function importSamples(tenant: Tenant, mapping: ImportMapping, skip: number[], seen: string[]): Promise<ActionResult<ImportResult>> {
  const today = await dbToday(tenant.workspaceId);
  const { localMidnight } = await datesOf(tenant.workspaceId);
  const underWay = new Map(SAMPLE_UNDER_WAY.map((s) => [s.name, s]));
  const names: string[] = [];
  const result = await runImport(tenant, SAMPLE_CSV, mapping, skip, seen, async (_tx, rows) => {
    const extras = new Map<number, RowExtras>();
    for (const r of rows) {
      const s = underWay.get(r.company.name);
      if (!s) continue;
      names.push(s.name);
      extras.set(r.row, { stage: s.stage, lastContactedAt: localMidnight(addDays(today, s.contacted)), nextFollowUpAt: localMidnight(addDays(today, s.due)) });
    }
    return { ok: true, data: { rows: extras, lookalikes: [] } };
  });
  if (!result.ok || names.length === 0) return result;
  const made = await withTenant(tenant, (tx) =>
    tx.company.findMany({ where: { workspaceId: tenant.workspaceId, archivedAt: null, name: { in: names }, notes: { endsWith: SAMPLE_NOTE } }, select: { id: true } }),
  );
  await claimCompanies(tenant, made.map((c) => c.id));
  return result;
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
