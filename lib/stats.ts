import { cache } from "react";
import { dbNow } from "@/lib/claims";
import { withTenant, type Tenant } from "@/lib/db";
import type { Stage } from "@/generated/prisma/enums";
import { ANSWERED_STAGES, STAGES } from "@/lib/stages";
import { scorecard, type OutreachRow, type Scorecard, type Split } from "@/lib/stats-math";

// Template stats (the Scorecard): reads the workspace's templates, outreach and companies in three
// flat queries inside withTenant, then hands them to lib/stats-math.ts, which does all the counting.
// The touch split needs each company's outreach in time order, which an aggregate can't give
// without raw SQL (kept to lib/claims.ts and lib/db.ts), so the outreach is read as rows: three
// queries whatever the size of the workspace, never one per template or company.
// The outreach read has no cap: every row is held in memory for one page view. That is fine into
// the tens of thousands of rows a student org will ever log; past roughly 50,000 this should move
// to a SQL function or view, added in a migration, that does the counting in Postgres.
//
// Archived templates are included (marked archived): their outreach is history the chair still
// needs. Archived companies' outreach counts too; only the "replied but nothing marked" gap leaves
// archived companies out, since nobody can act on those.

export type StatsView = Scorecard & { now: Date };

// Every outreach entry of the workspace, read once per request (React cache): the recap, the playbook and
// the stats all count the same rows, and it is the largest read in the app.
export const allOutreach = cache((userId: string, workspaceId: string) =>
  withTenant({ userId, workspaceId }, (tx) =>
    tx.outreach.findMany({
      where: { workspaceId },
      select: { id: true, companyId: true, senderId: true, templateId: true, channel: true, sentAt: true, gotReply: true, aiDraftId: true },
    }),
  ),
);

export async function workspaceStats(tenant: Tenant, split: Split = "none"): Promise<StatsView> {
  // The database's clock decides which sends are old enough to count (lib/stats-math.ts).
  const now = await dbNow();
  const { workspaceId } = tenant;
  // Two transactions, so they run side by side.
  const [outreach, data] = await Promise.all([allOutreach(tenant.userId, workspaceId), withTenant(tenant, async (tx) => {
    const templates = await tx.template.findMany({
      where: { workspaceId },
      select: { id: true, name: true, archivedAt: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    const companies = await tx.company.findMany({
      where: { workspaceId, OR: [{ outreach: { some: {} } }, { stage: { in: ANSWERED_STAGES } }] },
      select: { id: true, industry: true, stage: true, archivedAt: true },
    });
    return { templates, companies };
  })]);

  const industry = new Map(data.companies.map((c) => [c.id, c.industry]));
  const rows: OutreachRow[] = outreach.map(({ aiDraftId, ...o }) => ({ ...o, aiDrafted: aiDraftId !== null, industry: industry.get(o.companyId) ?? null }));
  const card = scorecard(
    {
      now,
      rows,
      templates: data.templates.map((t) => ({ id: t.id, name: t.name, archived: t.archivedAt !== null })),
      repliedCompanyIds: data.companies.filter((c) => c.archivedAt === null && ANSWERED_STAGES.includes(c.stage)).map((c) => c.id),
    },
    split,
  );
  return { ...card, now };
}

// The pipeline at a glance, for the top of the Stats page: how many open (not archived) companies
// sit in each stage. One GROUP BY inside withTenant.
export async function pipelineCounts(tenant: Tenant): Promise<Record<Stage, number>> {
  const rows = await withTenant(tenant, (tx) =>
    tx.company.groupBy({ by: ["stage"], where: { workspaceId: tenant.workspaceId, archivedAt: null }, _count: { _all: true } }),
  );
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const r of rows) counts[r.stage] = r._count._all;
  return counts;
}
