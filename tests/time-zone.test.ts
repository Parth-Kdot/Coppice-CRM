import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkspace } from "@/app/(app)/workspaces/actions";
import { updateTimeZone } from "@/app/(app)/[workspaceId]/settings/actions";
import type { Membership } from "@/lib/authz";
import { changeTimeZone, claimCompany, dbNow, dbToday, logOutreach, setFollowUp } from "@/lib/claims";
import { createCompany } from "@/lib/companies";
import { addDays, datesIn, DEFAULT_TIME_ZONE, formatYmd, isTimeZone } from "@/lib/dates";
import { prisma, withTenant } from "@/lib/db";
import { getQueueHome } from "@/lib/queue";
import { guessedZone, zoneLabel } from "@/lib/time-zones";
import { form } from "./helpers/form";
import { deleteOAuthClients, mcpClient, resultJson, restoreFetch, routeAppFetches } from "./helpers/oauth";
import { tokenCache } from "./helpers/mcp-tools";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// A club's time zone (workspace.timeZone) decides its "today", its due dates and the times it reads.
// Kiritimati (UTC+14) and Pago Pago (UTC-11) are 25 hours apart, so at every moment the two are on
// different days: a test that used one zone for both would fail whenever it ran.
const EAST = "Pacific/Kiritimati";
const WEST = "Pacific/Pago_Pago";
const OWNER: Membership = { userId: "ownerA", workspaceId: "a", role: "owner" };

const zoneOf = async (id = "a") => (await prisma.workspace.findUniqueOrThrow({ where: { id } })).timeZone;
const follow = (id: string) => withTenant(OWNER, (tx) => tx.company.findUniqueOrThrow({ where: { id }, select: { nextFollowUpAt: true, lastContactedAt: true, updatedAt: true } }));
async function company(name = "Acme") {
  const result = await createCompany(OWNER, { name });
  if (result.status !== "saved") throw new Error("seed company flagged");
  return result.companyId;
}

beforeEach(resetAndSeed);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("the day it is", () => {
  it("is each workspace's own, by the database clock", async () => {
    await changeTimeZone(OWNER, EAST);
    await prisma.workspace.update({ where: { id: "b" }, data: { timeZone: WEST } });
    const now = await dbNow();
    expect([await dbToday("a"), await dbToday("b")]).toEqual([datesIn(EAST).dayString(now), datesIn(WEST).dayString(now)]);
    expect(await dbToday("a")).not.toBe(await dbToday("b"));
  });

  it("sets what a follow-up date may be, and which midnight is stored", async () => {
    const id = await company();
    await changeTimeZone(OWNER, WEST);
    const today = await dbToday("a");
    expect((await setFollowUp(OWNER, id, today)).ok).toBe(true);
    expect((await follow(id)).nextFollowUpAt).toEqual(datesIn(WEST).localMidnight(today));
    // That same day is over in Kiritimati.
    await changeTimeZone(OWNER, EAST);
    expect((await setFollowUp(OWNER, id, today)).ok).toBe(false);
    expect((await setFollowUp(OWNER, id, await dbToday("a"))).ok).toBe(true);
  });

  it("decides what is overdue in the queue", async () => {
    const id = await company();
    await changeTimeZone(OWNER, WEST);
    await claimCompany(OWNER, id);
    await logOutreach(OWNER, id, { channel: "EMAIL", note: null, followUpOn: await dbToday("a") });
    const daysOver = async () => {
      const { nextFollowUpAt } = (await getQueueHome(OWNER)).yours.rows[0];
      return datesIn(await zoneOf()).daysBetween(nextFollowUpAt as Date, await dbNow());
    };
    expect(await daysOver()).toBe(0);
    await changeTimeZone(OWNER, EAST);
    expect(await daysOver()).toBeGreaterThanOrEqual(1);
  });
});

describe("changing it", () => {
  it("keeps every follow-up on its calendar day, across a daylight-saving change and back", async () => {
    const id = await company();
    const on = addDays(await dbToday("a"), 200);
    await setFollowUp(OWNER, id, on);
    const before = await follow(id);
    for (const zone of ["America/Los_Angeles", EAST, WEST, "Asia/Kolkata", DEFAULT_TIME_ZONE]) {
      expect(await changeTimeZone(OWNER, zone)).toBe(true);
      expect((await follow(id)).nextFollowUpAt).toEqual(datesIn(zone).localMidnight(on));
    }
    expect(await follow(id)).toEqual(before);
  });

  it("moves an imported contact day, and leaves a contact with a time of day alone", async () => {
    const [day, moment] = [await company("Imported"), await company("Logged")];
    const { localMidnight } = datesIn(DEFAULT_TIME_ZONE);
    const logged = new Date("2026-10-05T18:22:10.123Z");
    await withTenant(OWNER, async (tx) => {
      await tx.company.update({ where: { id: day }, data: { lastContactedAt: localMidnight("2026-10-05") } });
      await tx.company.update({ where: { id: moment }, data: { lastContactedAt: logged } });
    });
    await changeTimeZone(OWNER, "America/Los_Angeles");
    expect((await follow(day)).lastContactedAt).toEqual(datesIn("America/Los_Angeles").localMidnight("2026-10-05"));
    expect((await follow(moment)).lastContactedAt).toEqual(logged);
  });

  it("touches only the owner's own workspace", async () => {
    const other: Membership = { userId: "ownerB", workspaceId: "b", role: "owner" };
    const made = await createCompany(other, { name: "Theirs" });
    if (made.status !== "saved") throw new Error("seed");
    const on = addDays(await dbToday("b"), 3);
    await setFollowUp(other, made.companyId, on);
    await changeTimeZone(OWNER, EAST);
    const theirs = await withTenant(other, (tx) => tx.company.findUniqueOrThrow({ where: { id: made.companyId } }));
    expect(theirs.nextFollowUpAt).toEqual(datesIn(DEFAULT_TIME_ZONE).localMidnight(on));
    expect(await zoneOf("b")).toBe(DEFAULT_TIME_ZONE);
  });

  it("is for owners, from the list of places, in Settings", async () => {
    const save = (timeZone: string) => updateTimeZone(null, form({ workspaceId: "a", timeZone }));
    expect((await asUser("officerA", () => save("America/Chicago"))).ok).toBe(false);
    expect((await asUser("ownerB", () => save("America/Chicago"))).ok).toBe(false);
    for (const bad of ["", "EST", "+05:00", "Mars/Olympus", "America/Chicago'; --"]) {
      expect(await asUser("ownerA", () => save(bad))).toEqual({ ok: false, error: "Pick a time zone from the list." });
    }
    expect(await zoneOf()).toBe(DEFAULT_TIME_ZONE);
    expect((await asUser("ownerA", () => save("America/Chicago"))).ok).toBe(true);
    expect(await zoneOf()).toBe("America/Chicago");
  });

  it("says what day it is now when the move changes it", async () => {
    // Kiritimati and Pago Pago are 25 hours apart, so never on the same day.
    await changeTimeZone(OWNER, "Pacific/Pago_Pago");
    const moved = await asUser("ownerA", () => updateTimeZone(null, form({ workspaceId: "a", timeZone: "Pacific/Kiritimati" })));
    expect(moved).toEqual({ ok: true, data: { today: formatYmd(await dbToday("a"), { weekday: "short", month: "short", day: "numeric" }) } });
    const same = await asUser("ownerA", () => updateTimeZone(null, form({ workspaceId: "a", timeZone: "Pacific/Kiritimati" })));
    expect(same).toEqual({ ok: true, data: { today: null } });
  });

  it("is listed by the name people use now, not the one the browser kept", () => {
    expect(zoneLabel("Asia/Calcutta")).toContain("Kolkata");
    expect(zoneLabel("America/Coral_Harbour")).toContain("Atikokan");
  });

  it("can never store a name Postgres can't convert with", async () => {
    await expect(prisma.workspace.update({ where: { id: "a" }, data: { timeZone: "Mars/Olympus" } })).rejects.toThrow();
    expect(await changeTimeZone(OWNER, "Mars/Olympus")).toBe(false);
  });
});

describe("a new workspace", () => {
  const create = async (timeZone?: string) => {
    const error = await asUser("ownerA", () => createWorkspace(null, form({ name: "Zoned Club", ...(timeZone === undefined ? {} : { timeZone }) }))).catch((e) => e);
    return zoneOf(String((error as { digest?: string }).digest).split(";")[2].slice(1));
  };
  it("takes the zone its creator's browser is in", async () => {
    expect(await create("Europe/London")).toBe("Europe/London");
  });
  it("keeps the default when the browser says nothing, or nothing usable", async () => {
    expect(await create()).toBe(DEFAULT_TIME_ZONE);
  });
  it("is never refused over a zone", async () => {
    expect(await create("Mars/Olympus")).toBe(DEFAULT_TIME_ZONE);
  });
});

describe("outside the pages", () => {
  it("an agent reads and sets days in the workspace's zone", async () => {
    routeAppFetches();
    await deleteOAuthClients();
    try {
      await prisma.workspace.update({ where: { id: "a" }, data: { mcpEnabled: true } });
      await changeTimeZone(OWNER, EAST);
      const id = await company();
      const client = await mcpClient(await tokenCache()("ownerA"));
      const args = { workspaceId: "a", companyId: id };
      const today = await dbToday("a");
      await client.callTool({ name: "set_follow_up", arguments: { ...args, followUpOn: today } });
      const got = resultJson(await client.callTool({ name: "get_company", arguments: args })) as { company: Record<string, unknown>; followUpChanges: unknown[] };
      expect(got.company).toMatchObject({ nextFollowUpOn: today });
      expect(got.followUpChanges).toMatchObject([{ from: null, to: today }]);
      expect(resultJson(await client.callTool({ name: "get_workspace", arguments: { workspaceId: "a" } }))).toMatchObject({ workspace: { timeZone: EAST } });
    } finally {
      restoreFetch();
      await deleteOAuthClients();
      await prisma.session.deleteMany();
    }
  });
});

describe("names", () => {
  it("accepts places and refuses offsets and abbreviations", () => {
    for (const ok of ["America/New_York", "America/Argentina/Buenos_Aires", "UTC"]) expect(isTimeZone(ok), ok).toBe(true);
    for (const bad of ["EST", "+05:00", "GMT+5", "", "America/Nowhere"]) expect(isTimeZone(bad), bad).toBe(false);
  });
  it("keeps one spelling of Indiana and reads as a place", () => {
    expect(guessedZone("America/Indianapolis")).toBe(DEFAULT_TIME_ZONE);
    expect(guessedZone(7)).toBeUndefined();
    expect(zoneLabel(DEFAULT_TIME_ZONE)).toBe("Eastern time (Indiana)");
    expect(zoneLabel("America/Argentina/Buenos_Aires")).toBe("Buenos Aires, Argentina (America)");
    expect(zoneLabel("UTC")).toBe("UTC");
  });
});
