import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import type { Stage } from "@/generated/prisma/enums";
import { AuthzError } from "@/lib/authz";
import { claimCompanies, dbNow } from "@/lib/claims";
import { datesIn, DAY_MS, DEFAULT_TIME_ZONE } from "@/lib/dates";
import { prisma, withTenant } from "@/lib/db";
import { domainKey, nameKey } from "@/lib/duplicates";
import { DEMO_EMAIL_DOMAIN } from "./display";
import { DEMO_LIMITS } from "./limits";
import { DEMO_FACTS, DEMO_PEOPLE, DEMO_SPONSORS, DEMO_TEMPLATES, type DemoPerson, type DemoTemplateKey, type DemoTouch } from "./sponsors";

// The public try-it workspace. Every visitor who presses "Try the demo workspace" gets a fresh,
// private copy: a throwaway user, a workspace they own, and the made-up sponsors in ./sponsors.ts.
// Nothing is shared between visitors, so one visitor can't spoil the demo for the next, and the
// copy goes through the same membership checks and row-level security as any real workspace.
//
// Copies are marked two ways, and both must match before anything is deleted: the workspace slug
// starts with DEMO_SLUG_PREFIX and carries the time it was made, and the users' emails end with
// DEMO_EMAIL_DOMAIN (.invalid can never be a real address). Copies older than DEMO_TTL_MS are
// deleted the next time someone starts the demo, and once a day by the cron (lib/cleanup.ts).

export const DEMO_SLUG_PREFIX = "try-demo-";
export const DEMO_TTL_MS = 45 * 60 * 1000;
// The brakes on making copies live in ./limits.ts.
export { DEMO_LIMITS };
export const DEMO_MAX_LIVE = DEMO_LIMITS.sitewideLive;
export const DEMO_MAX_PER_MINUTE = DEMO_LIMITS.sitewidePerMinute;
export const DEMO_MAX_PER_IP_HOUR = DEMO_LIMITS.perNetworkPerHour;
export const DEMO_MAX_PER_HOUR = DEMO_LIMITS.sitewidePerHour;
const WINDOW_MS = DEMO_LIMITS.windowMs;

// Why no copy was made, so the landing page can say what is true: the per-minute brake clears within
// a minute, the hourly ones (this network's, and the whole site's) only when that hour is up.
export type DemoRefusal = { kind: "sitewide" } | { kind: "network"; retryAfterMs: number } | { kind: "sitewideHour"; retryAfterMs: number };

// What a demo visitor reads when they try something a demo copy keeps switched off: anything that
// reaches outside the copy (invites, assistants), changes the workspace itself, or takes in a file.
export const DEMO_REFUSAL = "This is a demo workspace, so this is switched off. Sign in with Google to start your own.";

// The header marks a try-it copy with a small "Demo" badge, so the name stays a plain club name.
const DEMO_NAME = "Northfield Motorsport";
// The dates in the sponsor list are moved so that this day lands on today. It sits a few days
// after the visitor's first follow-ups, so a visitor's first screen always has overdue follow-ups, one
// due today and more this week, whatever their time zone (dates show in the workspace's zone,
// which can be a day behind UTC in the evening).
const ANCHOR_DAY = Date.UTC(2026, 11, 6);

const id = () => randomBytes(12).toString("base64url");

// Whether a workspace is one of the try-it copies. Cached per request.
export const isDemoWorkspace = cache(async (workspaceId: string): Promise<boolean> => {
  const row = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { slug: true } });
  return row?.slug.startsWith(DEMO_SLUG_PREFIX) ?? false;
});

// The demo addresses and how they show on screen live in ./display.ts, which client code can import.
export { DEMO_EMAIL_DOMAIN, demoDisplayEmail, isDemoEmail, shownEmail } from "./display";

// For server actions and tools a demo copy keeps off: throws an AuthzError, which failure()
// (lib/action-failure.ts) turns into { ok: false, error: DEMO_REFUSAL }.
export async function refuseInDemo(workspaceId: string): Promise<void> {
  if (await isDemoWorkspace(workspaceId)) throw new AuthzError(DEMO_REFUSAL);
}

// The slug of a copy made at this moment, without its tag. The time is in milliseconds, 13 digits
// until the year 2286, so slugs sort by the time they were made and one comparison finds every
// copy older or newer than a moment. (createdAt can't be used: it is set back to the start of the
// sponsor list's history, more than a year ago, so the copy looks lived in.)
const slugAt = (ms: number) => `${DEMO_SLUG_PREFIX}${ms}`;

// How many copies are still within their time, and how many were started in the last minute.
async function countCopies(now: Date): Promise<{ live: number; lastMinute: number }> {
  const since = (ms: number) => prisma.workspace.count({ where: { slug: { startsWith: DEMO_SLUG_PREFIX, gte: slugAt(now.getTime() - ms) } } });
  const [live, lastMinute] = await Promise.all([since(DEMO_TTL_MS), since(60_000)]);
  return { live, lastMinute };
}

// Deletes copies older than DEMO_TTL_MS in one statement (each copy's rows go with it through the
// workspace's cascades), then demo users left with no workspace. POST /try runs it after the visitor
// has their answer, and the daily cron runs it too (lib/cleanup.ts). Returns countCopies.
export async function sweepDemoWorkspaces(now: Date): Promise<{ live: number; lastMinute: number }> {
  const expired = await prisma.workspace.deleteMany({ where: { slug: { startsWith: DEMO_SLUG_PREFIX, lt: slugAt(now.getTime() - DEMO_TTL_MS) } } });
  if (expired.count) {
    // Not people made in the last minutes: a copy being made right now has its people before its memberships.
    const before = new Date(now.getTime() - 5 * 60_000);
    await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN }, createdAt: { lt: before }, memberships: { none: {} } } });
  }
  return countCopies(now);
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

// An IPv6 household or campus is given a whole /64, so one computer there can use any of its 2^64
// addresses: the first four groups name the network. An IPv4 address counts as it is, also when it is
// written inside an IPv6 one ("::ffff:203.0.113.7").
export function networkOf(ip: string): string {
  const inside = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (inside) return inside[1];
  if (isIP(ip) !== 6) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("%")[0].split("::");
  const groups = (part: string) => (part ? part.split(":") : []);
  const [start, end] = [groups(head), groups(tail)];
  const zeros = ip.includes("::") ? Array(Math.max(0, 8 - start.length - end.length)).fill("0") : [];
  return [...start, ...zeros, ...end].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

// The rateLimit rows (the table Better Auth's limits use) that count new copies: one per network,
// "try:<address>", and one for the whole site. The site-wide key has no colon after "try",
// so no address can name it. In each row lastRequest is when its hour started.
const networkKey = (ip: string) => `try:${networkOf(ip)}`;
export const DEMO_SITEWIDE_KEY = "try-sitewide";

// Takes one of a row's `limit` slots for the hour, or says when the hour that is full started.
// Each step is one conditional update, so two presses at the same moment can't both take the last
// slot, and only one of them can start a new hour.
async function takeSlot(key: string, limit: number, now: Date): Promise<{ ok: true } | { ok: false; startedAt: bigint | null }> {
  const start = BigInt(now.getTime());
  const windowOpen = BigInt(now.getTime() - WINDOW_MS);
  for (let attempt = 0; attempt < 4; attempt++) {
    const counted = await prisma.rateLimit.updateMany({
      where: { key, lastRequest: { gt: windowOpen }, count: { lt: limit } },
      data: { count: { increment: 1 } },
    });
    if (counted.count) return { ok: true };
    const restarted = await prisma.rateLimit.updateMany({ where: { key, lastRequest: { lte: windowOpen } }, data: { count: 1, lastRequest: start } });
    if (restarted.count) return { ok: true };
    const row = await prisma.rateLimit.findUnique({ where: { key }, select: { count: true, lastRequest: true } });
    // Full for this hour. A row that isn't means another press restarted the hour between the two
    // updates above: go round again and count against the new hour.
    if (row && row.count >= limit && row.lastRequest > windowOpen) return { ok: false, startedAt: row.lastRequest };
    if (row) continue;
    try {
      await prisma.rateLimit.create({ data: { id: id(), key, count: 1, lastRequest: start } });
      return { ok: true };
    } catch {
      // Someone else made the row first: count against it.
    }
  }
  return { ok: false, startedAt: null };
}

// Gives back a slot taken in the current hour, for a press that ended up making no copy. Conditional
// like takeSlot: it never takes a count below zero or touches an hour that has already ended.
async function giveBackSlot(key: string, now: Date): Promise<void> {
  await prisma.rateLimit.updateMany({
    where: { key, count: { gt: 0 }, lastRequest: { gt: BigInt(now.getTime() - WINDOW_MS) } },
    data: { count: { decrement: 1 } },
  });
}

// How long until an hour that started at `startedAt` (ms since the epoch) is up: at least a minute,
// at most the hour.
function hourLeft(startedAt: bigint | null, now: Date): number {
  if (startedAt === null) return WINDOW_MS;
  return Math.min(WINDOW_MS, Math.max(60_000, Number(startedAt) + WINDOW_MS - now.getTime()));
}

// Takes one of this address's DEMO_LIMITS.perNetworkPerHour new copies, then one of the site's
// DEMO_LIMITS.sitewidePerHour. Refuses with the limit that was hit and how long until its hour is
// up. When the site's hour is full, the network's slot is given back, so a refused press costs the
// visitor nothing.
export async function takeDemoSlot(ip: string, now: Date): Promise<{ ok: true } | ({ ok: false } & DemoRefusal)> {
  const network = await takeSlot(networkKey(ip), DEMO_LIMITS.perNetworkPerHour, now);
  if (!network.ok) return { ok: false, kind: "network", retryAfterMs: hourLeft(network.startedAt, now) };
  const site = await takeSlot(DEMO_SITEWIDE_KEY, DEMO_LIMITS.sitewidePerHour, now);
  if (!site.ok) {
    await giveBackSlot(networkKey(ip), now);
    return { ok: false, kind: "sitewideHour", retryAfterMs: hourLeft(site.startedAt, now) };
  }
  return { ok: true };
}

// Gives back the slots takeDemoSlot took, when the per-minute or live-copies brake then refused the
// copy, so a busy minute doesn't use up the network's or the site's hour.
export async function returnDemoSlot(ip: string, now: Date): Promise<void> {
  await giveBackSlot(networkKey(ip), now);
  await giveBackSlot(DEMO_SITEWIDE_KEY, now);
}

// Whole minutes until a refused visitor can try again, rounded up, at least 1.
export const retryMinutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

const HOUR_MS = 60 * 60 * 1000;

// The assistants named in a copy's "What assistants changed" list. They are OAuth clients only so
// the list can show their names: shared by every copy, made once, disabled, with no secret, no
// redirect address and no grant types, so nothing can ever sign in through them. A copy never
// switches assistants on (mcpEnabled stays false), so no real assistant can reach a copy either.
export const DEMO_ASSISTANTS = [
  { clientId: "coppice-demo-claude", name: "Claude" },
  { clientId: "coppice-demo-chatgpt", name: "ChatGPT" },
  { clientId: "coppice-demo-cursor", name: "Cursor" },
] as const;

type Rows = {
  workspaceCreatedAt: Date;
  templates: Prisma.TemplateCreateManyInput[];
  companies: Prisma.CompanyCreateManyInput[];
  contacts: Prisma.ContactCreateManyInput[];
  stageChanges: Prisma.StageChangeCreateManyInput[];
  outreach: Prisma.OutreachCreateManyInput[];
  facts: Prisma.FactSheetItemCreateManyInput[];
  // "What assistants changed" in Settings: a few recent changes made through connected assistants.
  activity: Prisma.AssistantActivityCreateManyInput[];
  // Companies each person holds when the copy is made, claimed through lib/claims.ts.
  claims: Map<string, string[]>;
};

// Every row of a copy, built in memory from the sponsor list, with the list's dates moved so that
// ANCHOR_DAY lands on `today` (a UTC midnight taken from the database's clock). `people` are the
// user ids of the visitor (T) and the two teammates (R and J).
export function demoRows(workspaceId: string, people: Record<DemoPerson, string>, today: number): Rows {
  // A list day and a time of day, moved.
  const at = (day: string, minutes: number) => new Date(Date.parse(`${day}T00:00:00Z`) - ANCHOR_DAY + today + minutes * 60_000);
  const workspaceCreatedAt = at("2025-08-25", 15 * 60);

  const templateIds = {} as Record<DemoTemplateKey, string>;
  const templates: Prisma.TemplateCreateManyInput[] = [];
  for (const [key, t] of Object.entries(DEMO_TEMPLATES) as [DemoTemplateKey, (typeof DEMO_TEMPLATES)[DemoTemplateKey]][]) {
    templateIds[key] = id();
    templates.push({ id: templateIds[key], workspaceId, name: t.name, body: t.body, createdAt: at(t.createdOn, 14 * 60) });
  }

  // Built first and written with one createMany per table, so the transaction is a handful of
  // round trips to the database however long the list is.
  const companies: Prisma.CompanyCreateManyInput[] = [];
  const contacts: Prisma.ContactCreateManyInput[] = [];
  const stageChanges: Prisma.StageChangeCreateManyInput[] = [];
  const outreach: Prisma.OutreachCreateManyInput[] = [];
  const claims = new Map<string, string[]>(DEMO_PEOPLE.map((p) => [people[p], []]));
  // This board year's entries, for the assistant activity below.
  const logged: { companyId: string; by: string; when: Date; claimed: boolean }[] = [];

  for (const [ci, sponsor] of DEMO_SPONSORS.entries()) {
    const companyId = id();
    const owner = people[sponsor.owner];
    // Entries go out during the working day, at times that differ from company to company.
    const sentAt = (t: DemoTouch, ti: number) => at(t.day, (14 + ((ci * 3 + ti * 5) % 8)) * 60 + ((ci * 7 + ti * 13) % 60));
    const replyLag = (t: DemoTouch) => (t.replyHours ?? 5 + ((ci * 17) % 60)) * HOUR_MS;

    // Stage moves in the order they happened. Each comes at least an hour after the one before.
    let stage: Stage = "NOT_CONTACTED";
    let lastMove = 0;
    const move = (to: Stage, when: number, by: string) => {
      if (to === stage) return;
      const changedAt = new Date(Math.max(when, lastMove + HOUR_MS));
      stageChanges.push({ workspaceId, companyId, changedById: by, fromStage: stage, toStage: to, changedAt });
      stage = to;
      lastMove = changedAt.getTime();
    };

    let first: Date | null = null;
    let last: Date | null = null;
    const log = (touches: DemoTouch[], offset: number) =>
      touches.map((t, i) => {
        const when = sentAt(t, offset + i);
        first ??= when;
        last = when;
        outreach.push({
          workspaceId,
          companyId,
          senderId: people[t.by],
          templateId: t.template ? templateIds[t.template] : null,
          channel: t.channel,
          sentAt: when,
          note: t.note,
          gotReply: t.reply,
        });
        return { touch: t, when };
      });

    // Last board year: a sponsor that said yes then, and is renewed (or not) this year.
    const before = sponsor.lastYear ? log(sponsor.lastYear.touches, 0) : [];
    if (sponsor.lastYear && before.length > 0) {
      move("CONTACTED", before[0].when.getTime(), people[before[0].touch.by]);
      const reply = before.find((b) => b.touch.reply);
      if (reply) move("REPLIED", reply.when.getTime() + replyLag(reply.touch), people[reply.touch.by]);
      move("COMMITTED", at(sponsor.lastYear.committed, 20 * 60).getTime(), people[before[before.length - 1].touch.by]);
    }

    const sent = log(sponsor.touches, before.length);
    for (const s of sent) logged.push({ companyId, by: people[s.touch.by], when: s.when, claimed: !!sponsor.claim });
    if (sent.length > 0) {
      move("CONTACTED", sent[0].when.getTime(), people[sent[0].touch.by]);
      const reply = sent.find((s) => s.touch.reply);
      const closedAt = sponsor.closed ? at(sponsor.closed, 20 * 60).getTime() : 0;
      if (reply) {
        const repliedAt = reply.when.getTime() + replyLag(reply.touch);
        // A no that came straight back goes to Declined without stopping at Replied.
        if (sponsor.stage === "DECLINED" && !sponsor.talks) move("DECLINED", Math.max(repliedAt, closedAt), people[reply.touch.by]);
        else move("REPLIED", repliedAt, people[reply.touch.by]);
      }
      if (sponsor.talks) move("IN_CONVERSATION", at(sponsor.talks, 19 * 60).getTime(), owner);
      if (sponsor.closed) move(sponsor.stage, closedAt, owner);
    }
    if (stage !== sponsor.stage) throw new Error(`Demo sponsor ${sponsor.name} ends at ${stage}, not ${sponsor.stage}`);

    // Added a few days before the first entry; leads nobody has written to yet came in lately.
    const createdAt = first
      ? new Date((first as Date).getTime() - (2 + (ci % 6)) * DAY_MS)
      : new Date(today - (3 + (ci % 40)) * DAY_MS + 16 * HOUR_MS);
    companies.push({
      id: companyId,
      workspaceId,
      name: sponsor.name,
      website: `https://${sponsor.website}`,
      industry: sponsor.industry,
      notes: sponsor.notes,
      nameKey: nameKey(sponsor.name),
      domainKey: domainKey(`https://${sponsor.website}`),
      stage: sponsor.stage,
      lastContactedAt: last,
      nextFollowUpAt: sponsor.followUp ? at(sponsor.followUp, 15 * 60) : null,
      createdAt,
    });
    for (const contact of sponsor.contacts) contacts.push({ workspaceId, companyId, name: contact.name, title: contact.title, email: contact.email, createdAt });
    if (sponsor.claim) claims.get(owner)?.push(companyId);
  }

  // Written down when this board year started and checked again as the year went on, so none of
  // them reads as stale on the fact sheet (a fact over a year old is marked).
  const factDays = ["2026-08-24", "2026-08-24", "2026-09-14", "2026-09-14", "2026-10-05", "2026-11-16"];
  const facts: Prisma.FactSheetItemCreateManyInput[] = DEMO_FACTS.map((text, i) => {
    const written = at(factDays[i % factDays.length], 16 * 60 + i * 7);
    return { workspaceId, source: "MANUAL", text, createdById: people.T, createdAt: written, verifiedAt: new Date(written.getTime() + 20 * 60_000), verifiedById: people.T };
  });

  // The latest entries of the last two weeks, as an assistant would have logged them: each person's
  // assistant logs the email they just sent, and on a company they hold sets the follow-up too.
  // Rows of the same vocabulary the MCP tools write (lib/mcp/activity.ts), so Settings shows them.
  const recent = logged
    .filter((l) => l.when.getTime() > today - 14 * DAY_MS && l.when.getTime() < today + DAY_MS)
    .sort((a, b) => b.when.getTime() - a.when.getTime())
    .slice(0, 5);
  const activity: Prisma.AssistantActivityCreateManyInput[] = recent.flatMap((l, i) => {
    const clientId = DEMO_ASSISTANTS[i % DEMO_ASSISTANTS.length].clientId;
    const row = (tool: string, action: string, minutes: number): Prisma.AssistantActivityCreateManyInput => ({
      workspaceId,
      userId: l.by,
      clientId,
      tool,
      action,
      companyId: l.companyId,
      createdAt: new Date(l.when.getTime() + minutes * 60_000),
    });
    return l.claimed ? [row("log_outreach", "logged", 2), row("set_follow_up", "follow_up_set", 3)] : [row("log_outreach", "logged", 2)];
  });

  return { workspaceCreatedAt, templates, companies, contacts, stageChanges, outreach, facts, activity, claims };
}

// Makes one visitor's copy and returns the visitor's user id and the workspace id, or null when the
// brakes above say no.
export async function createDemoWorkspace(): Promise<{ userId: string; workspaceId: string } | null> {
  const now = await dbNow();
  const { live, lastMinute } = await countCopies(now);
  if (live >= DEMO_LIMITS.sitewideLive || lastMinute >= DEMO_LIMITS.sitewidePerMinute) return null;

  const tag = id().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const visitor = { id: `demo-${id()}`, name: "Taylor Brooks", email: `visitor-${tag}${DEMO_EMAIL_DOMAIN}` };
  const teammates = [
    { id: `demo-${id()}`, name: "Riley Chen", email: `riley-${tag}${DEMO_EMAIL_DOMAIN}` },
    { id: `demo-${id()}`, name: "Jordan Alvarez", email: `jordan-${tag}${DEMO_EMAIL_DOMAIN}` },
  ];
  const workspaceId = `demo-${id()}`;
  // The calendar day in the copy's own time zone (the default one), not the UTC day,
  // so in a US evening the first screen still has its overdue follow-ups and one due today.
  const today = Date.parse(`${datesIn(DEFAULT_TIME_ZONE).dayString(now)}T00:00:00Z`);
  const rows = demoRows(workspaceId, { T: visitor.id, R: teammates[0].id, J: teammates[1].id }, today);
  const createdAt = rows.workspaceCreatedAt;

  // The named assistants for the activity list, made once for every copy (see DEMO_ASSISTANTS).
  await prisma.oauthClient.createMany({
    data: DEMO_ASSISTANTS.map((a) => ({
      id: a.clientId,
      clientId: a.clientId,
      name: a.name,
      disabled: true,
      scopes: [],
      redirectUris: [],
      postLogoutRedirectUris: [],
      grantTypes: [],
      responseTypes: [],
      contacts: [],
    })),
    skipDuplicates: true,
  });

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

  await withTenant({ userId: visitor.id, workspaceId }, async (tx) => {
    await tx.template.createMany({ data: rows.templates });
    await tx.company.createMany({ data: rows.companies });
    await tx.contact.createMany({ data: rows.contacts });
    await tx.stageChange.createMany({ data: rows.stageChanges });
    await tx.outreach.createMany({ data: rows.outreach });
    await tx.factSheetItem.createMany({ data: rows.facts });
  });
  // An assistant's row can only be written as the person it acted for (the table's insert policy),
  // so each person's rows go in under their own tenant.
  for (const userId of new Set(rows.activity.map((a) => a.userId))) {
    await withTenant({ userId, workspaceId }, (tx) => tx.assistantActivity.createMany({ data: rows.activity.filter((a) => a.userId === userId) }));
  }

  // Open companies are held by whoever is working them, the visitor included, through lib/claims.ts
  // like prisma/seed-demo.ts does (only that file writes a claim): one statement a person.
  await Promise.all([...rows.claims.entries()].map(([userId, companyIds]) => claimCompanies({ userId, workspaceId }, companyIds)));

  return { userId: visitor.id, workspaceId };
}
