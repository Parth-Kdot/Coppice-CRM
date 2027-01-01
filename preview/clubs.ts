import { randomBytes } from "node:crypto";
import { approveCard, buildCodeCards, currentBoardYear, ownerView, setDeparting, startReport } from "@/lib/capsule";
import { dbNow } from "@/lib/claims";
import { DAY_MS } from "@/lib/dates";
import { prisma, withTenant } from "@/lib/db";
import { createDemoWorkspace } from "@/lib/demo/create";
import { previewImport } from "@/lib/csv";
import { SAMPLE_CSV } from "@/lib/import-sample";
import { importSamples } from "@/lib/import-sample-server";
import { nameKey } from "@/lib/duplicates";
import type { Membership } from "@/lib/authz";
import { complete } from "@/lib/onboarding";
import { NO_AI_KEY } from "./env";

// The throwaway clubs /preview-start opens, each owned by a made-up person. Every row they make can
// be found again: the workspace's slug starts with "review-" and the people's addresses end with
// REVIEW_EMAIL_DOMAIN (.example can never receive mail).
export const REVIEW_EMAIL_DOMAIN = "@review.example";

const id = () => randomBytes(12).toString("hex");
const shortTag = () => randomBytes(5).toString("hex");

export type OpenedClub = { userId: string; workspaceId: string };

export const createEmptyClub = () => newClub("empty");

// The same club after "Load 10 samples", with the tour put away.
export async function createSamplesClub(): Promise<OpenedClub | null> {
  const club = await newClub("samples");
  const sheet = await previewImport(club, SAMPLE_CSV, null);
  if (!sheet.ok) return null;
  const done = await importSamples(club, sheet.data.mapping, sheet.data.defaultSkips, sheet.data.seen);
  if (!done.ok) return null;
  await complete(club, "basics", "owner");
  return club;
}

// The demo a visitor gets, without its welcome card, which would sit over every page.
export async function createDemoClub(): Promise<OpenedClub | null> {
  const club = await createDemoWorkspace();
  if (club) await complete(club, "basics", "owner");
  return club;
}

async function newClub(kind: "empty" | "samples"): Promise<OpenedClub> {
  const now = await dbNow();
  const tag = shortTag();
  const user = { id: `review-${kind}-${tag}`, name: "Avery Cole", email: `avery-${tag}${REVIEW_EMAIL_DOMAIN}` };
  const workspaceId = `review-${id()}`;
  await prisma.user.create({ data: { ...user, emailVerified: true } });
  await prisma.workspace.create({
    data: {
      id: workspaceId,
      name: "Lakeside Robotics",
      slug: `review-${kind}-${tag}`,
      createdAt: now,
      memberships: { create: { id: id(), userId: user.id, role: "owner", createdAt: now } },
    },
  });
  return { userId: user.id, workspaceId };
}

// A year of outreach: the demo's rows, turned into an ordinary club so nothing the demo switches off is
// missing. Null when the demo's own limits on new copies say no.
export async function createBusyClub(): Promise<OpenedClub | null> {
  const copy = await createDemoWorkspace();
  if (!copy) return null;
  const { workspaceId, userId } = copy;
  const tag = shortTag();
  const members = await prisma.membership.findMany({ where: { workspaceId }, select: { userId: true, user: { select: { name: true } } } });
  for (const m of members) {
    const first = m.user.name.split(" ")[0].toLowerCase();
    await prisma.user.update({ where: { id: m.userId }, data: { email: `${first}-${tag}${REVIEW_EMAIL_DOMAIN}` } });
  }
  await prisma.workspace.update({ where: { id: workspaceId }, data: { slug: `review-busy-${tag}`, aiEnabled: process.env.GEMINI_API_KEY !== NO_AI_KEY } });

  const actor: Membership = { userId, workspaceId, role: "owner" };
  await complete(actor, "basics", "owner");
  await addOddCases(actor);
  await addAgentFact(actor);
  await addHandoff(actor, members.find((m) => m.userId !== userId)?.userId);
  await addDeletedClub(userId, tag);
  return copy;
}

// Made-up leads, enough to make a board column longer than it first shows.
const LEADS = ["Alder Ridge Bakery", "Basalt Climbing", "Cinder Lane Coffee", "Dovecote Design", "Ember Trail Outfitters", "Flint and Fern", "Gable House Realty", "Heron Bay Kayaks", "Inkwell Press", "Jasper Street Cycles", "Kiln and Clay", "Larch Hollow Farms"];

// The cases the demo's tidy list doesn't have: two companies that look alike, one that was emailed and
// has no follow-up date, and a long column.
async function addOddCases(owner: Membership): Promise<void> {
  const { workspaceId } = owner;
  await withTenant(owner, async (tx) => {
    await tx.company.createMany({ data: LEADS.map((name) => ({ workspaceId, name, nameKey: nameKey(name), industry: "Local business" })) });
    const original = await tx.company.findFirst({ where: { workspaceId, stage: "CONTACTED", claimedById: owner.userId }, orderBy: { name: "asc" } });
    if (original) {
      const name = `${original.name}, Inc.`;
      await tx.company.create({ data: { workspaceId, name, nameKey: nameKey(name), industry: original.industry } });
    }
    const undated = await tx.company.findFirst({ where: { workspaceId, stage: "CONTACTED", claimedById: null }, orderBy: { name: "asc" }, select: { id: true } });
    if (undated) await tx.company.updateMany({ where: { id: undated.id, workspaceId }, data: { nextFollowUpAt: null } });
  });
}

// A fact someone's agent added, which waits in a group of its own.
async function addAgentFact(owner: Membership): Promise<void> {
  const { workspaceId, userId } = owner;
  await withTenant(owner, async (tx) => {
    const fact = await tx.factSheetItem.create({ data: { workspaceId, source: "MANUAL", text: "We built and raced two cars last season.", createdById: userId }, select: { id: true } });
    await tx.assistantActivity.create({ data: { workspaceId, userId, tool: "save_fact", action: "added", targetId: fact.id } });
  });
}

// A handoff in progress: one person leaving, every relationship card written by code, two approved.
async function addHandoff(owner: Membership, leavingId: string | undefined): Promise<void> {
  if (leavingId) await setDeparting(owner, leavingId, true);
  const year = await currentBoardYear(owner.workspaceId);
  const started = await startReport(owner, year);
  if (!started.ok) return;
  await buildCodeCards(owner, started.data.reportId);
  const view = await ownerView(owner, year);
  if (!view.ok || !view.data) return;
  for (const card of view.data.cards.slice(0, 2)) await approveCard(owner, card.id);
}

// A club deleted yesterday, so "Deleted workspaces" has something to restore.
async function addDeletedClub(userId: string, tag: string): Promise<void> {
  const now = await dbNow();
  const createdAt = new Date(now.getTime() - 90 * DAY_MS);
  await prisma.workspace.create({
    data: {
      id: `review-${id()}`,
      name: "Northfield Karting",
      slug: `review-deleted-${tag}`,
      createdAt,
      deletedAt: new Date(now.getTime() - DAY_MS),
      memberships: { create: { id: id(), userId, role: "owner", createdAt } },
    },
  });
}
