import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aiGate } from "@/lib/ai/run";
import { checkMembership, AuthzError } from "@/lib/authz";
import { dbNow, dbToday } from "@/lib/claims";
import { currentBoardYear, loadRecap } from "@/lib/capsule";
import { addDays, datesIn, DEFAULT_TIME_ZONE } from "@/lib/dates";
import { getQueueHome } from "@/lib/queue";
import { pipelineCounts, workspaceStats } from "@/lib/stats";
import { prisma, withTenant } from "@/lib/db";
import { previewImport as previewAction } from "@/app/(app)/[workspaceId]/import/actions";
import { suggestColumns } from "@/app/(app)/[workspaceId]/import/smart-actions";
import { inviteMember, renameWorkspace, updateAiSettings, updateMcpSettings } from "@/app/(app)/[workspaceId]/settings/actions";
import { POST as tryDemo } from "@/app/try/route";
import { uploadFactSheet } from "@/lib/facts";
import {
  createDemoWorkspace,
  DEMO_EMAIL_DOMAIN,
  DEMO_LIMITS,
  DEMO_MAX_PER_HOUR,
  DEMO_MAX_PER_IP_HOUR,
  DEMO_REFUSAL,
  DEMO_SITEWIDE_KEY,
  DEMO_SLUG_PREFIX,
  DEMO_TTL_MS,
  isDemoWorkspace,
  retryMinutes,
  sweepDemoWorkspaces,
  takeDemoSlot,
} from "@/lib/demo/create";
import { DEMO_AI_MESSAGE } from "@/lib/demo/scripted-ai";
import { DEMO_SPONSORS } from "@/lib/demo/sponsors";
import { draftEmail } from "@/lib/drafts";
import { calls, fakeGemini } from "./helpers/gemini";
import { asUser, signedOut } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

const { dayString } = datesIn(DEFAULT_TIME_ZONE);

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// after() needs a real request. Here its work runs when the test asks for it.
const afterwards: (() => unknown)[] = [];
vi.mock("next/server", () => ({ after: (run: () => unknown) => void afterwards.push(run) }));

async function clearDemos() {
  await prisma.workspace.deleteMany({ where: { slug: { startsWith: DEMO_SLUG_PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } });
  await prisma.siteCounter.deleteMany({ where: { OR: [{ key: { startsWith: "try:" } }, { key: DEMO_SITEWIDE_KEY }] } });
}

beforeEach(async () => {
  await resetAndSeed();
  await clearDemos();
});
afterAll(clearDemos);

describe("try-it demo workspace", () => {
  it("gives each visitor a private copy of the made-up sponsors", async () => {
    const one = await createDemoWorkspace();
    const two = await createDemoWorkspace();
    expect(one && two).toBeTruthy();
    if (!one || !two) return;
    expect(one.workspaceId).not.toBe(two.workspaceId);
    expect(await isDemoWorkspace(one.workspaceId)).toBe(true);
    expect(await isDemoWorkspace("a")).toBe(false);

    const companies = await withTenant(one, (tx) => tx.company.findMany({ where: { workspaceId: one.workspaceId }, select: { name: true, website: true } }));
    expect(companies).toHaveLength(DEMO_SPONSORS.length);
    expect(companies.every((c) => c.website?.endsWith(".example.com"))).toBe(true);

    // A visitor is not a member of another visitor's copy, or of a real workspace.
    await expect(checkMembership(one.userId, two.workspaceId)).rejects.toBeInstanceOf(AuthzError);
    await expect(checkMembership(one.userId, "a")).rejects.toBeInstanceOf(AuthzError);
    const seen = await withTenant({ userId: one.userId, workspaceId: two.workspaceId }, (tx) => tx.company.count({ where: { workspaceId: two.workspaceId } }));
    expect(seen).toBe(0);
  });

  it("fills every screen: a full board, a busy queue, rated templates and a whole year to look back on", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const { workspaceId } = copy;

    // Lots of invented companies, every address on example.com, and a board with every stage in use.
    expect(DEMO_SPONSORS.length).toBeGreaterThanOrEqual(60);
    const companies = await withTenant(copy, (tx) =>
      tx.company.findMany({ where: { workspaceId }, select: { website: true, contacts: { select: { email: true } } } }),
    );
    expect(companies).toHaveLength(DEMO_SPONSORS.length);
    const emails = companies.flatMap((c) => c.contacts.map((k) => k.email ?? ""));
    expect(emails.length).toBeGreaterThan(companies.length);
    expect(emails.every((e) => /@[a-z0-9]+\.example\.com$/.test(e))).toBe(true);
    const stages = await pipelineCounts(copy);
    expect(stages.NOT_CONTACTED).toBeGreaterThanOrEqual(10);
    expect(stages.CONTACTED).toBeGreaterThanOrEqual(15);
    for (const stage of ["REPLIED", "IN_CONVERSATION", "COMMITTED", "DECLINED"] as const) expect(stages[stage]).toBeGreaterThanOrEqual(5);

    // The visitor's first screen: overdue follow-ups, one due today and more this week, others'
    // claims, some up for grabs, and fresh leads to claim on the tour.
    const today = await dbToday(workspaceId);
    const home = await getQueueHome(copy);
    const due = home.yours.rows.map((r) => dayString(r.nextFollowUpAt as Date));
    expect(due.filter((d) => d < today).length).toBeGreaterThanOrEqual(3);
    // Due all day, from its midnight.
    expect(due.filter((d) => d === today)).toHaveLength(1);
    const upcoming = await withTenant(copy, (tx) =>
      tx.company.findMany({ where: { workspaceId, claimedById: copy.userId }, select: { nextFollowUpAt: true } }),
    );
    const days = upcoming.map((c) => (c.nextFollowUpAt ? dayString(c.nextFollowUpAt) : ""));
    expect(days.filter((d) => d === today)).toHaveLength(1);
    expect(days.filter((d) => d > today && d <= addDays(today, 6)).length).toBeGreaterThanOrEqual(2);
    expect(home.heldByOthers.count).toBeGreaterThanOrEqual(3);
    expect(home.grabs.count).toBeGreaterThanOrEqual(2);
    expect(home.freshCount).toBeGreaterThanOrEqual(5);
    expect(home.needsOwner).toBeGreaterThanOrEqual(1);

    // Stats rate every template used enough and can name a best one.
    const stats = await workspaceStats(copy);
    expect(stats.templates.filter((t) => t.stat.status === "rated").length).toBeGreaterThanOrEqual(3);
    expect(stats.templates.find((t) => t.key === stats.activeVerdict.best)?.name).toBe("Career fair thank-you");

    // "Open your year": every page has something real to say.
    const recap = await loadRecap(copy);
    expect(recap.empty).toBe(false);
    expect(recap.team.companiesContacted).toBeGreaterThanOrEqual(45);
    expect(recap.team.outreachLogged).toBeGreaterThanOrEqual(120);
    expect(recap.team.companiesCommitted).toBeGreaterThanOrEqual(5);
    expect(recap.team.busiestMonth).not.toBeNull();
    expect(recap.story.months.filter((m) => m.count > 0).length).toBeGreaterThanOrEqual(5);
    expect(recap.team.longestThread?.count).toBeGreaterThanOrEqual(5);
    expect(recap.team.fastestReply).not.toBeNull();
    expect(recap.team.bestTemplate?.name).toBe("Career fair thank-you");
    expect(recap.story.channels).toHaveLength(4);
    expect(recap.story.people).toBe(3);
    expect(recap.story.open).toBeGreaterThanOrEqual(10);
    expect(recap.you.outreachLogged).toBeGreaterThan(0);
    expect(recap.you.committed).toBeGreaterThan(0);
    expect(recap.you.holding).toBeGreaterThanOrEqual(5);
    // Last board year has the renewed sponsors' history.
    const lastYear = await loadRecap(copy, (await currentBoardYear(workspaceId)) - 1);
    expect(lastYear.empty).toBe(false);
    expect(lastYear.team.companiesCommitted).toBeGreaterThanOrEqual(5);

    // Drafts have verified facts to draw on.
    const facts = await withTenant(copy, (tx) => tx.factSheetItem.count({ where: { workspaceId, verifiedAt: { not: null } } }));
    expect(facts).toBeGreaterThanOrEqual(5);
  });

  it("answers drafts from the script and never calls a model", async () => {
    fakeGemini();
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const company = await withTenant(copy, (tx) =>
      tx.company.findFirstOrThrow({ where: { workspaceId: copy.workspaceId, name: "Voltline Motors" }, select: { id: true, contacts: { select: { id: true } } } }),
    );
    const result = await draftEmail(copy, company.id, { kind: "FIRST_TOUCH", contactId: company.contacts[0].id, note: null });
    expect(calls).toHaveLength(0);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.length).toBeGreaterThan(0);
  });

  it("refuses AI features that have no script, before they fetch anything", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    // Research and Scout have scripts (tests/demo-scripts.test.ts); Smart import and fact sheet reads
    // are switched off in the demo before they get here, and have none.
    expect(await aiGate(copy, "IMPORT_ROWS")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
    expect(await aiGate(copy, "FACT_EXTRACTION")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
  });

  it("deletes expired copies and their users, and nothing else", async () => {
    const copy = await createDemoWorkspace();
    const second = await createDemoWorkspace();
    if (!copy || !second) throw new Error("no copy");
    // Still alive a minute before the end, and no longer counted as started in the last minute.
    const almost = await sweepDemoWorkspaces(new Date((await dbNow()).getTime() + DEMO_TTL_MS - 60_000));
    expect(almost).toEqual({ live: 2, lastMinute: 0 });
    const later = new Date((await dbNow()).getTime() + DEMO_TTL_MS + 1000);
    const left = await sweepDemoWorkspaces(later);
    expect(left.live).toBe(0);
    expect(await prisma.workspace.findUnique({ where: { id: copy.workspaceId } })).toBeNull();
    expect(await prisma.workspace.findUnique({ where: { id: second.workspaceId } })).toBeNull();
    expect(await prisma.user.count({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } })).toBe(0);
    expect(await prisma.workspace.findUnique({ where: { id: "a" } })).not.toBeNull();
  });
});

describe("old copies and the visitor's request", () => {
  it("an expired copy doesn't count as live, and goes after the next visitor has been answered", async () => {
    const old = await createDemoWorkspace();
    if (!old) throw new Error("no copy");
    await prisma.workspace.update({ where: { id: old.workspaceId }, data: { slug: `${DEMO_SLUG_PREFIX}${Date.now() - DEMO_TTL_MS - 60_000}-old` } });
    afterwards.length = 0;
    const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    const response = await signedOut(() => tryDemo(new Request(`${base}/try`, { method: "POST", headers: { origin: base, "x-forwarded-for": "198.51.100.77" } })));
    expect(response.headers.get("location")).toMatch(/\/demo-/);
    expect(await prisma.workspace.findUnique({ where: { id: old.workspaceId } })).not.toBeNull();
    expect(afterwards).toHaveLength(1);
    await afterwards[0]();
    expect(await prisma.workspace.findUnique({ where: { id: old.workspaceId } })).toBeNull();
  });
});

describe("POST /try", () => {
  const BASE = "http://localhost:3000";
  // A random address per test, so the per-address count starts at zero.
  const octet = () => Math.floor(Math.random() * 254) + 1;
  const ip = () => `10.${octet()}.${octet()}.${octet()}`;
  const press = (from: string, headers: Record<string, string> = {}) =>
    tryDemo(new Request(`${BASE}/try`, { method: "POST", headers: { origin: BASE, "sec-fetch-site": "same-origin", "x-forwarded-for": `${from}, 10.0.0.1`, ...headers } }));
  const where = (response: Response) => new URL(response.headers.get("location") ?? "", BASE);
  const copies = () => prisma.workspace.count({ where: { slug: { startsWith: DEMO_SLUG_PREFIX } } });

  it("makes a copy and signs the visitor in for as long as the copy lasts", async () => {
    const response = await signedOut(() => press(ip()));
    expect(response.status).toBe(303);
    expect(where(response).pathname).toMatch(/^\/demo-/);
    expect(response.headers.get("set-cookie")).toContain(`Max-Age=${DEMO_TTL_MS / 1000}`);
    expect(DEMO_TTL_MS).toBe(45 * 60 * 1000);
  });

  it("refuses a press from another site and makes nothing", async () => {
    const cross = await signedOut(() => press(ip(), { origin: "https://evil.example", "sec-fetch-site": "cross-site" }));
    expect(cross.status).toBe(303);
    expect(where(cross).pathname).toBe("/");
    const noOrigin = await signedOut(() => tryDemo(new Request(`${BASE}/try`, { method: "POST" })));
    expect(where(noOrigin).pathname).toBe("/");
    expect(await copies()).toBe(0);
  });

  it(`makes at most ${DEMO_MAX_PER_IP_HOUR} copies an hour for one address`, async () => {
    expect(DEMO_MAX_PER_IP_HOUR).toBe(25);
    const visitor = ip();
    // All but the last of the hour's slots taken straight (making 24 whole copies is slow), then the
    // last one and one more through the button.
    for (let i = 0; i < DEMO_MAX_PER_IP_HOUR - 1; i++) expect((await takeDemoSlot(visitor, await dbNow())).ok).toBe(true);
    expect(where(await signedOut(() => press(visitor))).pathname).toMatch(/^\/demo-/);
    // The refusal says it is this network's hourly allowance, with the real wait (the hour started
    // moments ago, so close to the full hour), not "try again in a minute".
    const refused = where(await signedOut(() => press(visitor)));
    expect(refused.pathname).toBe("/");
    expect(refused.searchParams.get("demo")).toBe("network");
    expect(Number(refused.searchParams.get("wait"))).toBeGreaterThanOrEqual(59);
    expect(Number(refused.searchParams.get("wait"))).toBeLessThanOrEqual(60);
    expect(await copies()).toBe(1);
    // Another address still gets one.
    expect(where(await signedOut(() => press(ip()))).pathname).toMatch(/^\/demo-/);
  });

  it(`makes at most ${DEMO_MAX_PER_HOUR} copies an hour across every address, with its own refusal`, async () => {
    expect(DEMO_MAX_PER_HOUR).toBe(200);
    const now = await dbNow();
    // The site's hour started 20 minutes ago and has one copy left.
    await prisma.siteCounter.create({ data: { key: DEMO_SITEWIDE_KEY, count: DEMO_MAX_PER_HOUR - 1, windowStart: new Date(now.getTime() - 20 * 60_000) } });
    expect(where(await signedOut(() => press(ip()))).pathname).toMatch(/^\/demo-/);

    // The next address is refused with the site's hour and how long is left of it.
    const visitor = ip();
    const refused = where(await signedOut(() => press(visitor)));
    expect(refused.pathname).toBe("/");
    expect(refused.searchParams.get("demo")).toBe("full");
    expect(Number(refused.searchParams.get("wait"))).toBeGreaterThanOrEqual(39);
    expect(Number(refused.searchParams.get("wait"))).toBeLessThanOrEqual(40);
    expect(await copies()).toBe(1);
    // That refused press cost its network nothing.
    expect((await prisma.siteCounter.findUnique({ where: { key: `try:${visitor}` } }))?.count).toBe(0);
    const slot = await takeDemoSlot(ip(), now);
    if (slot.ok || slot.kind !== "sitewideHour") throw new Error("expected the site-wide hourly refusal");
    expect(retryMinutes(slot.retryAfterMs)).toBe(40);

    // Once the site's hour is up, copies start again.
    expect((await takeDemoSlot(ip(), new Date(now.getTime() + 41 * 60_000))).ok).toBe(true);
  });

  it("never takes more than the site's hourly copies when presses race", async () => {
    const now = await dbNow();
    await prisma.siteCounter.create({ data: { key: DEMO_SITEWIDE_KEY, count: DEMO_MAX_PER_HOUR - 3, windowStart: new Date(now.getTime() - 60_000) } });
    const slots = await Promise.all(Array.from({ length: 8 }, () => takeDemoSlot(ip(), now)));
    expect(slots.filter((s) => s.ok)).toHaveLength(3);
    expect((await prisma.siteCounter.findUnique({ where: { key: DEMO_SITEWIDE_KEY } }))?.count).toBe(DEMO_MAX_PER_HOUR);
  });

  it("says how long is left of a network's hour, not the whole hour", async () => {
    const visitor = ip();
    const now = await dbNow();
    // The hour started 45 minutes ago and its copies are used up.
    await prisma.siteCounter.create({
      data: { key: `try:${visitor}`, count: DEMO_LIMITS.perNetworkPerHour, windowStart: new Date(now.getTime() - 45 * 60_000) },
    });
    const slot = await takeDemoSlot(visitor, now);
    expect(slot.ok).toBe(false);
    if (slot.ok || slot.kind !== "network") throw new Error("expected the network refusal");
    expect(retryMinutes(slot.retryAfterMs)).toBe(15);
    expect(where(await signedOut(() => press(visitor))).search).toBe("?demo=network&wait=15");
    // Once that hour is up the same network gets a copy again.
    expect((await takeDemoSlot(visitor, new Date(now.getTime() + 16 * 60_000))).ok).toBe(true);
  });

  it("keeps the site-wide refusal short: try again in a minute", async () => {
    // Fill the last minute's site-wide allowance with copies made just now.
    const now = await dbNow();
    await prisma.workspace.createMany({
      data: Array.from({ length: DEMO_LIMITS.sitewidePerMinute }, (_, i) => ({ id: `busy-${i}`, name: "Busy", createdAt: now, slug: `${DEMO_SLUG_PREFIX}${now.getTime() - 1000}-b${i}` })),
    });
    const visitor = ip();
    const response = await signedOut(() => press(visitor));
    expect(where(response).search).toBe("?demo=busy");
    expect(await copies()).toBe(DEMO_LIMITS.sitewidePerMinute);
    // The press made nothing, so the network's and the site's hourly slots it took are given back.
    expect((await prisma.siteCounter.findUnique({ where: { key: `try:${visitor}` } }))?.count).toBe(0);
    expect((await prisma.siteCounter.findUnique({ where: { key: DEMO_SITEWIDE_KEY } }))?.count).toBe(0);
  });

  it("sends a visitor with a live copy back to it even when their network's hour is used up", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const visitor = ip();
    for (let i = 0; i < DEMO_LIMITS.perNetworkPerHour; i++) expect((await takeDemoSlot(visitor, await dbNow())).ok).toBe(true);
    const response = await asUser(copy.userId, () => press(visitor));
    expect(where(response).pathname).toBe(`/${copy.workspaceId}`);
    expect(await copies()).toBe(1);
  });

  it("sends a demo visitor back to the copy they already have", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const response = await asUser(copy.userId, () => press(ip()));
    expect(where(response).pathname).toBe(`/${copy.workspaceId}`);
    expect(await copies()).toBe(1);
  });

  it("sends someone signed in with a real account to their workspaces", async () => {
    const response = await asUser("ownerA", () => press(ip()));
    expect(where(response).pathname).toBe("/workspaces");
    expect(await copies()).toBe(0);
  });
});

describe("what a demo copy keeps switched off", () => {
  const form = (fields: Record<string, string | File>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };
  const csvFile = () => new File(["name\nAcme\n"], "list.csv", { type: "text/csv" });
  const refused = { ok: false, error: DEMO_REFUSAL };

  it("refuses imports, invites and workspace settings, and changes nothing", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const workspaceId = copy.workspaceId;
    const as = <T>(run: () => Promise<T>) => asUser(copy.userId, run);

    expect(await as(() => previewAction(null, form({ workspaceId, file: csvFile() })))).toEqual(refused);
    expect(await as(() => suggestColumns(null, form({ workspaceId, file: csvFile() })))).toEqual(refused);
    expect(await as(() => inviteMember(null, form({ workspaceId, email: "friend@example.com", role: "member" })))).toEqual(refused);
    expect(await as(() => renameWorkspace(null, form({ workspaceId, name: "Mine now" })))).toEqual(refused);
    expect(await as(() => updateAiSettings(null, form({ workspaceId, enabled: "true", limit: "1000" })))).toEqual(refused);
    expect(await as(() => updateMcpSettings(null, form({ workspaceId, enabled: "true" })))).toEqual(refused);
    expect(await uploadFactSheet({ ...copy, role: "owner" }, "packet.pdf", new Uint8Array([1, 2, 3]))).toEqual(refused);

    const after = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true, mcpEnabled: true, aiMonthlyLimit: true } });
    expect(after).toEqual({ name: "Northfield Motorsport", mcpEnabled: false, aiMonthlyLimit: 300 });
    expect(await prisma.invitation.count({ where: { workspaceId } })).toBe(0);
  });
});
