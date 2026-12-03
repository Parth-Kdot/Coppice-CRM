import type { Prisma } from "@/generated/prisma/client";
import type { BriefStatus, ProspectLane, ProspectStatus } from "@/generated/prisma/enums";
import { clampText } from "@/lib/ai/schema";
import { dbNow } from "@/lib/claims";
import { createCompany, type CompanyFields, type SaveResult } from "@/lib/companies";
import { withTenant, type Tenant } from "@/lib/db";
import { COMPANY_LIMITS, LANE_LABELS } from "@/lib/limits";
import { notFound } from "@/lib/messages";
import { countedRun, EMPTY_SUMMARY, type ScoutSummary } from "@/lib/research/scout";
import { SKIP_MESSAGES, type SkipReason } from "@/lib/research/urls";
import type { ActionResult } from "@/lib/validation";
import { workspaceRow } from "@/lib/workspaces";

// Deciding Prospect Scout's suggestions (lib/research/scout.ts makes them). Any member may add one
// as a company or set it aside, the same as creating a company: ProspectCandidate has the standard
// tenant policy. Adding always goes through the normal company save, look-alike check included.

const NOT_FOUND = notFound("Suggestion");
// How many suggestions the page and list_prospects look through at once.
export const PROSPECTS_SHOWN_MAX = 200;

export type ProspectView = {
  id: string;
  name: string;
  website: string | null;
  lane: ProspectLane;
  quote: string;
  flagged: boolean;
  status: ProspectStatus;
  createdAt: Date;
  // The page it was found on, as the run read it.
  pageLabel: string;
  pageUrl: string | null;
  lookalikes: { id: string; name: string }[];
};

export type RunPageView = { position: number; label: string; lane: ProspectLane; url: string; finalUrl: string | null; skipped: string | null; injection: string[] };
export type LatestRun = { id: string; status: BriefStatus; createdAt: Date; createdBy: string; summary: ScoutSummary; pages: RunPageView[] };

export type ProspectList = { prospects: ProspectView[]; setAside: ProspectView[]; latest: LatestRun | null };

const readSummary = (value: unknown): ScoutSummary => {
  const out = { ...EMPTY_SUMMARY };
  if (value && typeof value === "object") {
    for (const key of Object.keys(out) as (keyof ScoutSummary)[]) {
      const n = (value as Record<string, unknown>)[key];
      if (typeof n === "number" && Number.isFinite(n)) out[key] = n;
    }
  }
  return out;
};

// The fields of a suggestion the list shows, plus what it needs to find its page and look-alikes.
const CANDIDATE_SELECT = {
  id: true,
  runId: true,
  page: true,
  name: true,
  nameKey: true,
  website: true,
  domainKey: true,
  lane: true,
  quote: true,
  flagged: true,
  status: true,
  lookalikeIds: true,
  createdAt: true,
} as const;

// The new suggestions no company matches yet, by name key or site (someone may have added one by
// hand since the run).
async function withoutSavedCompanies<T extends { nameKey: string; domainKey: string | null }>(tx: Prisma.TransactionClient, tenant: Tenant, fresh: T[]): Promise<T[]> {
  const domains = fresh.flatMap((c) => (c.domainKey ? [c.domainKey] : []));
  const matching = await tx.company.findMany({
    where: { workspaceId: tenant.workspaceId, OR: [{ nameKey: { in: fresh.map((c) => c.nameKey) } }, ...(domains.length > 0 ? [{ domainKey: { in: domains } }] : [])] },
    select: { nameKey: true, domainKey: true },
  });
  const takenNames = new Set(matching.map((c) => c.nameKey));
  const takenSites = new Set(matching.flatMap((c) => (c.domainKey ? [c.domainKey] : [])));
  return fresh.filter((c) => !takenNames.has(c.nameKey) && !(c.domainKey && takenSites.has(c.domainKey)));
}

// New suggestions newest first, the set-aside ones, and the latest finished run. A new suggestion
// whose name or site now matches a company (someone added it by hand since) is hidden.
export async function listProspects(tenant: Tenant, { lane }: { lane?: ProspectLane } = {}): Promise<ProspectList> {
  return withTenant(tenant, async (tx) => {
    const where = { workspaceId: tenant.workspaceId, ...(lane ? { lane } : {}) };
    const order = [{ createdAt: "desc" as const }, { id: "desc" as const }];
    const [fresh, aside] = await Promise.all([
      tx.prospectCandidate.findMany({ where: { ...where, status: "NEW" }, select: CANDIDATE_SELECT, orderBy: order, take: PROSPECTS_SHOWN_MAX }),
      tx.prospectCandidate.findMany({ where: { ...where, status: "SET_ASIDE" }, select: CANDIDATE_SELECT, orderBy: order, take: PROSPECTS_SHOWN_MAX }),
    ]);

    const open = await withoutSavedCompanies(tx, tenant, fresh);

    const all = [...open, ...aside];
    const runIds = [...new Set(all.map((c) => c.runId))];
    const pages = await tx.prospectRunPage.findMany({
      where: { workspaceId: tenant.workspaceId, runId: { in: runIds } },
      select: { runId: true, position: true, label: true, finalUrl: true },
    });
    const pageOf = new Map(pages.map((p) => [`${p.runId}:${p.position}`, p]));
    const lookalikeIds = [...new Set(all.flatMap((c) => c.lookalikeIds))];
    const named = await tx.company.findMany({ where: { workspaceId: tenant.workspaceId, id: { in: lookalikeIds } }, select: { id: true, name: true } });
    const nameOf = new Map(named.map((c) => [c.id, c.name]));

    const view = (c: (typeof all)[number]): ProspectView => {
      const page = pageOf.get(`${c.runId}:${c.page}`);
      return {
        id: c.id,
        name: c.name,
        website: c.website,
        lane: c.lane,
        quote: c.quote,
        flagged: c.flagged,
        status: c.status,
        createdAt: c.createdAt,
        pageLabel: page?.label ?? "a Scout page",
        pageUrl: page?.finalUrl ?? null,
        lookalikes: c.lookalikeIds.flatMap((id) => (nameOf.has(id) ? [{ id, name: nameOf.get(id) as string }] : [])),
      };
    };

    return { prospects: open.map(view), setAside: aside.map(view), latest: await latestRun(tx, tenant) };
  });
}

// The latest finished run (READY, NO_PAGES or FAILED) with the pages it read, for the summary box.
async function latestRun(tx: Prisma.TransactionClient, tenant: Tenant): Promise<LatestRun | null> {
  const run = await tx.prospectRun.findFirst({
    where: { workspaceId: tenant.workspaceId, status: { in: ["READY", "NO_PAGES", "FAILED"] } },
    select: { id: true, status: true, createdAt: true, summary: true, createdBy: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (!run) return null;
  const runPages = await tx.prospectRunPage.findMany({
    where: { workspaceId: tenant.workspaceId, runId: run.id },
    select: { position: true, label: true, lane: true, url: true, finalUrl: true, skipReason: true, injection: true },
    orderBy: { position: "asc" },
  });
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    createdBy: run.createdBy.name,
    summary: readSummary(run.summary),
    pages: runPages.map((p) => ({
      position: p.position,
      label: p.label,
      lane: p.lane,
      url: p.url,
      finalUrl: p.finalUrl,
      skipped: p.skipReason ? (SKIP_MESSAGES[p.skipReason as SkipReason] ?? "The page couldn't be read.") : null,
      injection: p.injection,
    })),
  };
}

// This person's runs in the last 24 hours, as the daily limit counts them (for the page).
export async function scoutRunsToday(tenant: Tenant): Promise<number> {
  const since = new Date((await dbNow()).getTime() - 24 * 60 * 60 * 1000);
  return withTenant(tenant, (tx) => tx.prospectRun.count({ where: { workspaceId: tenant.workspaceId, createdById: tenant.userId, createdAt: { gte: since }, ...countedRun } }));
}

// The line put in a new company's notes: where Scout found it.
export function foundNote(pageLabel: string, quote: string, pageUrl: string | null): string {
  return clampText(`Found by Prospect Scout on ${pageLabel}: "${quote}"${pageUrl ? ` ${pageUrl}` : ""}`, COMPANY_LIMITS.notes);
}

export type ProspectPrefill = { prospectId: string; name: string; website: string; notes: string };

// What the Add a company form starts with when opened from a suggestion: only a NEW suggestion of
// this workspace, while AI is on. Anything else opens the plain form.
export async function prospectPrefill(tenant: Tenant, prospectId: string): Promise<ProspectPrefill | null> {
  if (!(await workspaceRow(tenant.workspaceId)).aiEnabled) return null;
  return withTenant(tenant, async (tx) => {
    const c = await tx.prospectCandidate.findFirst({
      where: { id: prospectId, workspaceId: tenant.workspaceId, status: "NEW" },
      select: { id: true, runId: true, page: true, name: true, website: true, quote: true },
    });
    if (!c) return null;
    const page = await tx.prospectRunPage.findFirst({ where: { workspaceId: tenant.workspaceId, runId: c.runId, position: c.page }, select: { label: true, finalUrl: true } });
    return {
      prospectId: c.id,
      name: clampText(c.name, COMPANY_LIMITS.name),
      website: c.website ?? "",
      notes: foundNote(page?.label ?? "a Scout page", c.quote, page?.finalUrl ?? null),
    };
  });
}

// After a company was saved from a suggestion: marks it ADDED, once. A conditional update, so two
// saves at the same moment mark it once; 0 (already decided, or another workspace's id) is not an
// error, and never undoes the save.
export async function markProspectAdded(tenant: Tenant, prospectId: string, companyId: string): Promise<number> {
  const now = await dbNow();
  return withTenant(tenant, async (tx) => {
    const { count } = await tx.prospectCandidate.updateMany({
      where: { id: prospectId, workspaceId: tenant.workspaceId, status: "NEW" },
      data: { status: "ADDED", companyId, decidedById: tenant.userId, decidedAt: now },
    });
    return count;
  });
}

// "Set aside" (aside) or "Bring back". `changed` is false when it already was that way.
export async function setProspectAside(tenant: Tenant, prospectId: string, aside: boolean): Promise<ActionResult<{ changed: boolean }>> {
  const now = await dbNow();
  const [from, to]: [ProspectStatus, ProspectStatus] = aside ? ["NEW", "SET_ASIDE"] : ["SET_ASIDE", "NEW"];
  return withTenant(tenant, async (tx) => {
    const { count } = await tx.prospectCandidate.updateMany({
      where: { id: prospectId, workspaceId: tenant.workspaceId, status: from },
      data: { status: to, decidedById: tenant.userId, decidedAt: now },
    });
    if (count === 1) return { ok: true, data: { changed: true } };
    const current = await tx.prospectCandidate.findFirst({ where: { id: prospectId, workspaceId: tenant.workspaceId }, select: { status: true } });
    if (!current) return NOT_FOUND;
    if (current.status === to) return { ok: true, data: { changed: false } };
    return { ok: false, error: "That suggestion was already added as a company." };
  });
}

// Adding a suggestion from an assistant (MCP decide_prospect): AI on, a NEW suggestion of this
// workspace, then the normal company save, unchanged (look-alikes come back to ask about), then
// the mark. The app's Add form does the same in two steps (companies/actions.ts).
export async function acceptProspect(
  tenant: Tenant,
  prospectId: string,
  overrides: Partial<CompanyFields>,
  separateFrom: string[] = [],
): Promise<ActionResult<SaveResult>> {
  const prefill = await prospectPrefill(tenant, prospectId);
  if (!prefill) return NOT_FOUND;
  const fields: CompanyFields = {
    name: overrides.name ?? prefill.name,
    industry: overrides.industry ?? null,
    website: overrides.website ?? (prefill.website || null),
    notes: overrides.notes ?? prefill.notes,
  };
  const result = await createCompany(tenant, fields, separateFrom);
  if (result.status === "saved") await markProspectAdded(tenant, prospectId, result.companyId);
  return { ok: true, data: result };
}

export const laneLabel = (lane: ProspectLane) => LANE_LABELS[lane];
