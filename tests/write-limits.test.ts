import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addContact, createCompany } from "@/app/(app)/[workspaceId]/companies/actions";
import { runImport } from "@/app/(app)/[workspaceId]/import/actions";
import * as companies from "@/lib/companies";
import { prisma, withTenant } from "@/lib/db";
import { DAY_LIMIT, DAY_LIMIT_DEMO, MAX_COMPANIES, MAX_COMPANIES_DEMO, WRITE_LIMITS, importSaves, limitDay, limitWrites } from "@/lib/write-limits";
import { form } from "./helpers/form";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// How fast one person may save, and how many companies a workspace may hold (lib/write-limits.ts).

const OWNER = { userId: "ownerA", workspaceId: "a" };
const spend = (kind: string, count: number) =>
  prisma.$executeRaw`INSERT INTO "McpRateLimit" VALUES ('ownerA', ${kind}, date_trunc('minute', now()), ${count}), ('ownerA', ${kind}, date_trunc('minute', now()) + interval '1 minute', ${count})`;
const fill = (count: number) =>
  withTenant(OWNER, (tx) => tx.company.createMany({ data: Array.from({ length: count }, (_, i) => ({ workspaceId: "a", name: `Filler ${i}`, nameKey: `filler ${i}` })) }));
const companyCount = () => withTenant(OWNER, (tx) => tx.company.count({ where: { workspaceId: "a" } }));
const mapping = { name: 0, industry: null, website: null, notes: null, contactName: null, contactEmail: null };
const importForm = (rows: number) => {
  const data = form({ workspaceId: "a", mapping: JSON.stringify(mapping), skip: "[]", seen: "[]" });
  data.set("file", new File([`Name\n${Array.from({ length: rows }, (_, i) => `Sheet row ${i}`).join("\n")}`], "sheet.csv"));
  return data;
};

beforeAll(resetAndSeed);
beforeEach(async () => {
  await prisma.mcpRateLimit.deleteMany();
  await prisma.siteCounter.deleteMany();
  await withTenant(OWNER, (tx) => tx.company.deleteMany({ where: { workspaceId: "a" } }));
  await prisma.workspace.update({ where: { id: "a" }, data: { slug: "a" } });
});
afterAll(() => prisma.$disconnect());

describe("saves per minute", () => {
  it("lets a person save up to the limit, then says when to try again", async () => {
    await spend("save", WRITE_LIMITS.save - 1);
    await limitWrites("ownerA");
    await expect(limitWrites("ownerA")).rejects.toThrow(/^That's a lot of changes in one minute, so this one wasn't saved\. Try again in \d+ seconds?\.$/);
    // Everyone else, and the other kinds, have their own counts.
    await limitWrites("officerA");
    await limitWrites("ownerA", "import");
  });

  it("an action past the limit saves nothing", async () => {
    await spend("save", WRITE_LIMITS.save);
    const refused = { ok: false, error: expect.stringContaining("a lot of changes in one minute") };
    expect(await asUser("ownerA", () => createCompany(null, form({ workspaceId: "a", name: "Acme" })))).toEqual(refused);
    expect(await asUser("ownerA", () => addContact(null, form({ workspaceId: "a", companyId: "c".repeat(25), name: "Sam" })))).toEqual(refused);
    expect(await companyCount()).toBe(0);
  });

  it("imports have their own, lower limit", async () => {
    await spend("import", WRITE_LIMITS.import);
    expect(await asUser("ownerA", () => runImport(null, importForm(1)))).toEqual({ ok: false, error: expect.stringContaining("a lot of changes in one minute") });
  });
});

describe("saves per day", () => {
  const spent = (userId: string, count: number, hoursAgo = 1) =>
    prisma.siteCounter.create({ data: { key: `saves:${userId}`, windowStart: new Date(Date.now() - hoursAgo * 60 * 60 * 1000), count } });

  it("stops at the day's limit, says how long, and starts again a day later", async () => {
    await spent("ownerA", DAY_LIMIT - 1);
    await limitWrites("ownerA");
    await expect(limitWrites("ownerA")).rejects.toThrow("so this wasn't saved. Try again in 23 hours.");
    await limitWrites("officerA");
    await spent("ownerB", DAY_LIMIT, 25);
    await limitWrites("ownerB");
  });

  it("an import counts by its size, and a refused one adds nothing", async () => {
    expect([importSaves("Name"), importSaves("a".repeat(10_001)), importSaves("a".repeat(3 * 1024 * 1024))]).toEqual([1, 2, 315]);
    await asUser("ownerA", () => runImport(null, importForm(2)));
    expect((await prisma.siteCounter.findUniqueOrThrow({ where: { key: "saves:ownerA" } })).count).toBe(1);
    await prisma.siteCounter.update({ where: { key: "saves:ownerA" }, data: { count: DAY_LIMIT - 1 } });
    await expect(limitDay("ownerA", 2)).rejects.toThrow("more than one person can save in a day");
    await limitDay("ownerA");
    expect(await asUser("ownerA", () => runImport(null, importForm(1)))).toEqual({ ok: false, error: expect.stringContaining("more than one person can save in a day") });
    expect(await companyCount()).toBe(2);
  });

  it("previewing an import costs nothing, and a demo visitor has a lower limit", async () => {
    await limitWrites("ownerA", "import");
    expect(await prisma.siteCounter.count()).toBe(0);
    await spent("demo-visitor", DAY_LIMIT_DEMO);
    await expect(limitDay("demo-visitor")).rejects.toThrow("more than one person can save in a day");
  });
});

describe("companies per workspace", () => {
  it("a demo copy stops at its own lower maximum, by hand and by import", async () => {
    await prisma.workspace.update({ where: { id: "a" }, data: { slug: "try-demo-0000000000000-x" } });
    await fill(MAX_COMPANIES_DEMO - 1);
    expect(await companies.createCompany(OWNER, { name: "The last one" })).toMatchObject({ status: "saved" });
    await expect(companies.createCompany(OWNER, { name: "One too many" })).rejects.toThrow("A workspace can hold 200 companies");
    expect(await companyCount()).toBe(MAX_COMPANIES_DEMO);
  });

  it("a real workspace goes past the demo's maximum and stops at its own, and an import goes in whole or not at all", async () => {
    await fill(MAX_COMPANIES - 2);
    expect(await asUser("ownerA", () => runImport(null, importForm(3)))).toEqual({
      ok: false,
      error: "A workspace can hold 10,000 companies, archived ones included. This one has 9,998, so there is no room for 3 more.",
    });
    expect(await companyCount()).toBe(MAX_COMPANIES - 2);
    expect(await asUser("ownerA", () => runImport(null, importForm(2)))).toMatchObject({ ok: true, data: { imported: 2 } });
  });
});
