import { randomBytes } from "node:crypto";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { AuthzError } from "@/lib/authz";
import { claimCompany, dbNow } from "@/lib/claims";
import { DAY_MS } from "@/lib/dates";
import { prisma, withTenant } from "@/lib/db";
import { domainKey, nameKey } from "@/lib/duplicates";
import { DEMO_SPONSORS } from "./sponsors";

// The public try-it workspace. Every visitor who presses "Try the demo workspace" gets a fresh,
// private copy: a throwaway user, a workspace they own, and the made-up sponsors in ./sponsors.ts.
// Nothing is shared between visitors, so one visitor can't spoil the demo for the next, and the
// copy goes through the same membership checks and row-level security as any real workspace.
//
// Copies are marked two ways, and both must match before anything is deleted: the workspace slug
// starts with DEMO_SLUG_PREFIX and carries the time it was made, and the users' emails end with
// DEMO_EMAIL_DOMAIN (.invalid can never be a real address). Copies older than DEMO_TTL_MS are
// deleted the next time someone starts the demo.

export const DEMO_SLUG_PREFIX = "try-demo-";
export const DEMO_EMAIL_DOMAIN = "@demo.coppice.invalid";
export const DEMO_TTL_MS = 45 * 60 * 1000;
// Brakes on a public button that writes rows: at most this many copies alive at once, at most this
// many started in the last minute across everyone, and at most DEMO_MAX_PER_IP_HOUR new copies an
// hour from one address (POST /try).
export const DEMO_MAX_LIVE = 300;
export const DEMO_MAX_PER_MINUTE = 60;
export const DEMO_MAX_PER_IP_HOUR = 5;
const IP_WINDOW_MS = 60 * 60 * 1000;

// What a demo visitor reads when they try something a demo copy keeps switched off: anything that
// reaches outside the copy (invites, assistants), changes the workspace itself, or takes in a file.
export const DEMO_REFUSAL = "This is a demo workspace, so this is switched off. Sign in with Google to start your own.";

// The header marks a try-it copy with a small "Demo" badge, so the name stays a plain club name.
const DEMO_NAME = "Electrathon Racing";
// The dates in the sponsor list are moved so that this day lands on today. It sits three days
// after the list's first follow-up, so a visitor's first screen always has overdue follow-ups, one
// due today and more this week, whatever their time zone (dates show in the workspace's zone,
// which can be a day behind UTC in the evening).
const ANCHOR_DAY = Date.UTC(2026, 11, 6);

const id = () => randomBytes(12).toString("base64url");

// Whether a workspace is one of the try-it copies. Cached per request.
export const isDemoWorkspace = cache(async (workspaceId: string): Promise<boolean> => {
  const row = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { slug: true } });
  return row?.slug.startsWith(DEMO_SLUG_PREFIX) ?? false;
});

export const isDemoEmail = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);

// For server actions and tools a demo copy keeps off: throws an AuthzError, which failure()
// (lib/action-failure.ts) turns into { ok: false, error: DEMO_REFUSAL }.
export async function refuseInDemo(workspaceId: string): Promise<void> {
  if (await isDemoWorkspace(workspaceId)) throw new AuthzError(DEMO_REFUSAL);
}

// The slug of a copy made at this moment, without its tag. The time is in milliseconds, 13 digits
// until the year 2286, so slugs sort by the time they were made and one comparison finds every
// copy older or newer than a moment. (createdAt can't be used: it is set 60 days back, so the
// copy's history looks lived in.)
const slugAt = (ms: number) => `${DEMO_SLUG_PREFIX}${ms}`;

// Deletes copies older than DEMO_TTL_MS in one statement (each copy's rows go with it through the
// workspace's cascades), then demo users left with no workspace. Returns how many copies are still
// alive and how many were started in the last minute.
export async function sweepDemoWorkspaces(now: Date): Promise<{ live: number; lastMinute: number }> {
  const copies = { startsWith: DEMO_SLUG_PREFIX };
  const expired = await prisma.workspace.deleteMany({ where: { slug: { ...copies, lt: slugAt(now.getTime() - DEMO_TTL_MS) } } });
  if (expired.count) {
    await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN }, memberships: { none: {} } } });
  }
  const [live, lastMinute] = await Promise.all([
    prisma.workspace.count({ where: { slug: copies } }),
    prisma.workspace.count({ where: { slug: { ...copies, gte: slugAt(now.getTime() - 60_000) } } }),
  ]);
  return { live, lastMinute };
}

// The copy a demo visitor is already using, while it lasts, so pressing the button again (or the
// back button and the button) doesn't make another one.
export async function liveDemoCopy(userId: string, now: Date): Promise<string | null> {
  const membership = await prisma.membership.findFirst({
    where: { userId, workspace: { slug: { startsWith: DEMO_SLUG_PREFIX, gte: slugAt(now.getTime() - DEMO_TTL_MS) } } },
    select: { workspaceId: true },
  });
  return membership?.workspaceId ?? null;
}

// Takes one of an address's DEMO_MAX_PER_IP_HOUR new copies, counted in the rateLimit table Better
// Auth's limits use (key "try:<address>", lastRequest is when the hour started). False when the
// hour's copies are used up. Each step is one conditional update, so two presses at the same
// moment can't both take the last one.
export async function takeDemoSlot(ip: string, now: Date): Promise<boolean> {
  const key = `try:${ip}`;
  const start = BigInt(now.getTime());
  const windowOpen = BigInt(now.getTime() - IP_WINDOW_MS);
  for (let attempt = 0; attempt < 2; attempt++) {
    const counted = await prisma.rateLimit.updateMany({
      where: { key, lastRequest: { gt: windowOpen }, count: { lt: DEMO_MAX_PER_IP_HOUR } },
      data: { count: { increment: 1 } },
    });
    if (counted.count) return true;
    const restarted = await prisma.rateLimit.updateMany({ where: { key, lastRequest: { lte: windowOpen } }, data: { count: 1, lastRequest: start } });
    if (restarted.count) return true;
    if (await prisma.rateLimit.findUnique({ where: { key }, select: { id: true } })) return false;
    try {
      await prisma.rateLimit.create({ data: { id: id(), key, count: 1, lastRequest: start } });
      return true;
    } catch {
      // Someone from the same address made the row first: count against it.
    }
  }
  return false;
}

// Makes one visitor's copy and returns the visitor's user id and the workspace id, or null when the
// brakes above say no.
export async function createDemoWorkspace(): Promise<{ userId: string; workspaceId: string } | null> {
  const now = await dbNow();
  const { live, lastMinute } = await sweepDemoWorkspaces(now);
  if (live >= DEMO_MAX_LIVE || lastMinute >= DEMO_MAX_PER_MINUTE) return null;

  const tag = id().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const visitor = { id: `demo-${id()}`, name: "Taylor Brooks", email: `visitor-${tag}${DEMO_EMAIL_DOMAIN}` };
  const teammates = [
    { id: `demo-${id()}`, name: "Riley Chen", email: `riley-${tag}${DEMO_EMAIL_DOMAIN}` },
    { id: `demo-${id()}`, name: "Jordan Alvarez", email: `jordan-${tag}${DEMO_EMAIL_DOMAIN}` },
  ];
  const workspaceId = `demo-${id()}`;
  const createdAt = new Date(now.getTime() - 60 * DAY_MS);

  // Users, the workspace and memberships are not tenant tables, so they are written outside
  // withTenant, the same way prisma/seed-demo.ts writes them.
  await prisma.user.createMany({ data: [visitor, ...teammates].map((u) => ({ ...u, emailVerified: true })) });
  await prisma.workspace.create({
    data: { id: workspaceId, name: DEMO_NAME, slug: `${DEMO_SLUG_PREFIX}${now.getTime()}-${tag}`, createdAt, aiEnabled: true, aiMonthlyLimit: 300 },
  });
  await prisma.membership.createMany({
    data: [
      { id: id(), workspaceId, userId: visitor.id, role: "owner", createdAt },
      ...teammates.map((t) => ({ id: id(), workspaceId, userId: t.id, role: "member", createdAt })),
    ],
  });

  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const shift = (day: string | null) => (day ? new Date(Date.parse(`${day}T15:00:00Z`) - ANCHOR_DAY + today) : null);
  const people = [visitor.id, ...teammates.map((t) => t.id)];

  const claims = await withTenant({ userId: visitor.id, workspaceId }, async (tx) => {
    const templates = [
      {
        id: id(),
        workspaceId,
        name: "First touch",
        body: "Hi {{firstName}},\n\nI'm on the sponsorship team at {{orgName}}. We build and race a single-seat electric car, and we'd love to talk about a partnership this season.\n\nCould I send over our sponsorship packet?\n\n{{senderName}}\n{{orgName}}",
      },
      {
        id: id(),
        workspaceId,
        name: "Follow-up",
        body: "Hi {{firstName}},\n\nFollowing up on my note last week about sponsoring {{orgName}}. Happy to share the race schedule or set up a 15-minute call, whichever is easier.\n\n{{senderName}}\n{{orgName}}",
      },
    ];
    await tx.template.createMany({ data: templates.map((t) => ({ ...t, createdAt })) });

    // Built first and written with one createMany per table, so the transaction is a handful of
    // round trips to the database however long the list is.
    const companies: Prisma.CompanyCreateManyInput[] = [];
    const contacts: Prisma.ContactCreateManyInput[] = [];
    const stageChanges: Prisma.StageChangeCreateManyInput[] = [];
    const outreach: Prisma.OutreachCreateManyInput[] = [];
    const claims: { by: string; companyId: string }[] = [];
    for (const [index, sponsor] of DEMO_SPONSORS.entries()) {
      const owner = people[index % people.length];
      const lastContactedAt = shift(sponsor.lastContacted);
      const nextFollowUpAt = shift(sponsor.followUp);
      const companyId = id();
      // Active conversations are held by whoever is working them; the visitor holds some. Claimed
      // after the insert through lib/claims.ts, like prisma/seed-demo.ts does.
      if (sponsor.stage === "CONTACTED" || sponsor.stage === "REPLIED") claims.push({ by: owner, companyId });
      companies.push({
        id: companyId,
        workspaceId,
        name: sponsor.name,
        website: `https://${sponsor.website}`,
        industry: sponsor.industry,
        notes: sponsor.ask > 0 ? `Ask: $${sponsor.ask.toLocaleString("en-US")}. ${sponsor.notes}` : sponsor.notes,
        nameKey: nameKey(sponsor.name),
        domainKey: domainKey(`https://${sponsor.website}`),
        stage: sponsor.stage,
        lastContactedAt,
        nextFollowUpAt,
        createdAt,
      });
      contacts.push({ workspaceId, companyId, name: sponsor.contact.name, title: sponsor.contact.title, email: sponsor.contact.email, createdAt });
      if (sponsor.stage !== "NOT_CONTACTED") {
        stageChanges.push({ workspaceId, companyId, changedById: owner, fromStage: "NOT_CONTACTED", toStage: sponsor.stage, changedAt: lastContactedAt ?? createdAt });
      }
      if (lastContactedAt) {
        const replied = sponsor.stage === "REPLIED" || sponsor.stage === "COMMITTED" || sponsor.stage === "DECLINED";
        outreach.push({ workspaceId, companyId, senderId: owner, templateId: templates[0].id, channel: "EMAIL", sentAt: lastContactedAt, note: sponsor.notes, gotReply: replied });
      }
    }
    await tx.company.createMany({ data: companies });
    await tx.contact.createMany({ data: contacts });
    await tx.stageChange.createMany({ data: stageChanges });
    await tx.outreach.createMany({ data: outreach });
    return claims;
  });
  for (const claim of claims) await claimCompany({ userId: claim.by, workspaceId }, claim.companyId);

  return { userId: visitor.id, workspaceId };
}
