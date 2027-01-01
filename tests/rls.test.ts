import { afterAll, beforeEach, describe, expect, it, test } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { prisma, withTenant, type Tenant } from "@/lib/db";
import { Client } from "pg";
import { testDatabaseUrls } from "./test-db";
import { resetAndSeed } from "./helpers/seed";

// Row-level security, tested against the real database as app_user (the role the app uses).
// Seed: workspace "a" (ownerA owner, officerA officer) and "b" (ownerB owner), each with one
// company, contact, template and outreach row.
const A: Tenant = { userId: "ownerA", workspaceId: "a" };
const OFFICER_A: Tenant = { userId: "officerA", workspaceId: "a" };
const B: Tenant = { userId: "ownerB", workspaceId: "b" };

const TENANT_TABLES = [
  "Company",
  "Contact",
  "Template",
  "Outreach",
  "StageChange",
  "CompanyPairDecision",
  "AiRun",
  "FactSheet",
  "FactSheetPage",
  "FactSheetItem",
  "AiDraft",
  "ImportSession",
  "ImportChunk",
  "ResearchSource",
  "CompanyBrief",
  "CompanyBriefPage",
  "OnboardingProgress",
  "AssistantActivity",
  "PreviousVersion",
  "WeeklyBrief",
  "FollowUpChange",
  "ProspectRun",
  "ProspectRunPage",
  "ProspectCandidate",
  "AiLimitEvent",
] as const;

async function seedTenantRows(tenant: Tenant, suffix: string) {
  await withTenant(tenant, async (tx) => {
    const { workspaceId, userId } = tenant;
    await tx.company.create({ data: { id: `co-${suffix}`, workspaceId, name: `Company ${suffix}`, nameKey: `company ${suffix}` } });
    await tx.contact.create({ data: { id: `ct-${suffix}`, workspaceId, companyId: `co-${suffix}`, name: "Sam" } });
    await tx.previousVersion.create({ data: { id: `pv-${suffix}`, workspaceId, companyId: `co-${suffix}`, subjectId: `co-${suffix}`, field: "NOTES", value: "old", replacedById: userId } });
    await tx.template.create({ data: { id: `tp-${suffix}`, workspaceId, name: "First touch", body: "Hi" } });
    await tx.outreach.create({
      data: { id: `or-${suffix}`, workspaceId, companyId: `co-${suffix}`, senderId: userId, templateId: `tp-${suffix}` },
    });
    await tx.followUpChange.create({
      data: { id: `fu-${suffix}`, workspaceId, companyId: `co-${suffix}`, changedById: userId, toAt: new Date("2026-12-04T05:00:00Z"), changedAt: new Date("2026-11-25T12:00:00Z") },
    });
  });
}

// Every tenant table's rows as one tenant sees them.
const visibleIds = (tenant: Tenant) =>
  withTenant(tenant, async (tx) => ({
    companies: (await tx.company.findMany({ select: { id: true } })).map((r) => r.id),
    contacts: (await tx.contact.findMany({ select: { id: true } })).map((r) => r.id),
    templates: (await tx.template.findMany({ select: { id: true } })).map((r) => r.id),
    outreach: (await tx.outreach.findMany({ select: { id: true } })).map((r) => r.id),
  }));

const NOTHING = { companies: [], contacts: [], templates: [], outreach: [] };

beforeEach(async () => {
  await resetAndSeed();
  await seedTenantRows(A, "a");
  await seedTenantRows(B, "b");
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("the database role", () => {
  it("the app connects as app_user, which can't bypass row-level security", async () => {
    const [role] = await prisma.$queryRaw<{ user: string; super: boolean; bypass: boolean }[]>`
      SELECT current_user AS user, rolsuper AS super, rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ user: "app_user", super: false, bypass: false });
  });

  test.for(TENANT_TABLES)("%s has row-level security enabled and forced", async (table) => {
    const [row] = await prisma.$queryRaw<{ enabled: boolean; forced: boolean }[]>`
      SELECT relrowsecurity AS enabled, relforcerowsecurity AS forced FROM pg_class WHERE relname = ${table}`;
    expect(row).toEqual({ enabled: true, forced: true });
  });

  it("every table with a workspaceId has a policy", async () => {
    const rows = await prisma.$queryRaw<{ table: string; enabled: boolean }[]>`
      SELECT c.relname AS table, c.relrowsecurity AS enabled
      FROM information_schema.columns col
      JOIN pg_class c ON c.relname = col.table_name
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE col.table_schema = 'public' AND col.column_name = 'workspaceId'`;
    const unprotected = rows.filter((r) => !r.enabled).map((r) => r.table).sort();
    // A new tenant table that forgets its policy shows up here and fails the test.
    expect(unprotected).toEqual([]);
  });

  it("every table has row-level security, the sign-in tables too", async () => {
    const rows = await prisma.$queryRaw<{ table: string }[]>`
      SELECT c.relname AS table FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity AND c.relname <> '_prisma_migrations'`;
    expect(rows).toEqual([]);
  });

  // Supabase gives its own roles (anon, authenticated) rights on new tables. Should one ever be handed a
  // grant here, it still sees no session, sign-in or address, and can write none.
  it("shows a role that isn't the app's nothing in the sign-in tables, even with a grant", async () => {
    const owner = new Client({ connectionString: testDatabaseUrls().ownerUrl });
    await owner.connect();
    try {
      await owner.query("BEGIN");
      await owner.query("CREATE ROLE rls_stranger");
      await owner.query("GRANT USAGE ON SCHEMA public TO rls_stranger");
      await owner.query("GRANT SELECT, UPDATE ON ALL TABLES IN SCHEMA public TO rls_stranger");
      await owner.query("SET LOCAL ROLE rls_stranger");
      for (const table of ["user", "session", "account", "verification", "workspace", "membership", "invitation", "jwks", "oauthRefreshToken", "SiteCounter"]) {
        expect((await owner.query(`SELECT count(*)::int AS n FROM public."${table}"`)).rows, table).toEqual([{ n: 0 }]);
      }
      expect((await owner.query(`UPDATE public."user" SET name = 'x'`)).rowCount).toBe(0);
    } finally {
      await owner.query("ROLLBACK");
      await owner.end();
    }
  });

  it("app_user can't read Prisma's migration history", async () => {
    await expect(prisma.$queryRaw`SELECT 1 FROM "_prisma_migrations"`).rejects.toThrow(/permission denied/);
  });

  it("app_user can't empty or drop a table", async () => {
    await expect(prisma.$executeRaw`TRUNCATE "Company"`).rejects.toThrow(/permission denied/);
    await expect(prisma.$executeRaw`DROP TABLE "Contact"`).rejects.toThrow(/must be owner|permission denied/);
  });

  it("every function we define pins its search_path, so it can't be pointed at look-alike tables", async () => {
    // A function without a fixed search_path looks tables up by whatever schemas the caller has
    // on its path. Pinning it (search_path = '') and naming tables in full closes that door.
    // This is the check Supabase's security advisor runs; a new function that skips it fails here.
    const unpinned = await prisma.$queryRaw<{ name: string }[]>`
      SELECT n.nspname || '.' || p.proname AS name
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname IN ('public', 'private')
        AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')`;
    expect(unpinned.map((f) => f.name)).toEqual([]);
  });
});

describe("without withTenant, it fails closed", () => {
  it("every tenant table looks empty", async () => {
    expect(await prisma.company.count()).toBe(0);
    expect(await prisma.contact.count()).toBe(0);
    expect(await prisma.template.count()).toBe(0);
    expect(await prisma.outreach.count()).toBe(0);
  });

  it("writes are refused", async () => {
    await expect(prisma.company.create({ data: { workspaceId: "a", name: "Sneaky", nameKey: "sneaky" } })).rejects.toThrow(
      /row-level security/,
    );
  });

  it("the tenant settings don't leak to the next query on the same connection", async () => {
    for (let i = 0; i < 10; i++) {
      await visibleIds(A);
      expect(await prisma.company.count()).toBe(0);
    }
  });
});

describe("inside withTenant", () => {
  it("each workspace sees only its own rows", async () => {
    expect(await visibleIds(A)).toEqual({
      companies: ["co-a"],
      contacts: ["ct-a"],
      templates: ["tp-a"],
      outreach: ["or-a"],
    });
    expect(await visibleIds(B)).toEqual({
      companies: ["co-b"],
      contacts: ["ct-b"],
      templates: ["tp-b"],
      outreach: ["or-b"],
    });
  });

  it("officers see their workspace's rows too", async () => {
    expect((await visibleIds(OFFICER_A)).companies).toEqual(["co-a"]);
  });

  it("asking for B's rows by workspace id or row id from A finds nothing", async () => {
    await withTenant(A, async (tx) => {
      expect(await tx.company.findMany({ where: { workspaceId: "b" } })).toEqual([]);
      expect(await tx.company.findUnique({ where: { id: "co-b" } })).toBeNull();
      expect(await tx.contact.findUnique({ where: { id: "ct-b" } })).toBeNull();
    });
  });

  it("A can't update or delete B's rows", async () => {
    await withTenant(A, async (tx) => {
      expect((await tx.company.updateMany({ where: { id: "co-b" }, data: { name: "Hacked" } })).count).toBe(0);
      expect((await tx.contact.deleteMany({ where: { id: "ct-b" } })).count).toBe(0);
      expect((await tx.outreach.updateMany({ where: {}, data: { note: "x" } })).count).toBe(1);
    });
    const b = await visibleIds(B);
    expect(b).toEqual({ companies: ["co-b"], contacts: ["ct-b"], templates: ["tp-b"], outreach: ["or-b"] });
    expect(await withTenant(B, (tx) => tx.company.findUnique({ where: { id: "co-b" } }))).toMatchObject({
      name: "Company b",
    });
  });

  it("A can't move its own row into B", async () => {
    await expect(
      withTenant(A, (tx) => tx.company.update({ where: { id: "co-a" }, data: { workspaceId: "b" } })),
    ).rejects.toThrow(/row-level security/);
  });

  const plantInB: [string, (tx: Prisma.TransactionClient) => Promise<unknown>][] = [
    ["a company", (tx) => tx.company.create({ data: { workspaceId: "b", name: "Planted", nameKey: "planted" } })],
    ["a template", (tx) => tx.template.create({ data: { workspaceId: "b", name: "x", body: "x" } })],
    [
      "a follow-up history row",
      (tx) => tx.followUpChange.create({ data: { workspaceId: "b", companyId: "co-b", changedById: "ownerA", toAt: new Date(), changedAt: new Date() } }),
    ],
  ];
  test.for(plantInB)("A can't create %s in workspace B", async ([, create]) => {
    await expect(withTenant(A, create)).rejects.toThrow(/row-level security/);
    expect(await visibleIds(B)).toMatchObject({ companies: ["co-b"], templates: ["tp-b"] });
  });

  it("follow-up history: each workspace reads only its own, and app_user can't change or delete a row, even its own", async () => {
    const ids = (tenant: Tenant) => withTenant(tenant, async (tx) => (await tx.followUpChange.findMany({ select: { id: true } })).map((r) => r.id));
    expect(await ids(A)).toEqual(["fu-a"]);
    expect(await ids(B)).toEqual(["fu-b"]);
    expect(await withTenant(A, (tx) => tx.followUpChange.findMany({ where: { workspaceId: "b" } }))).toEqual([]);
    await expect(withTenant(A, (tx) => tx.$executeRaw`UPDATE "FollowUpChange" SET "toAt" = now() WHERE id = 'fu-a'`)).rejects.toThrow(/permission denied/);
    await expect(withTenant(A, (tx) => tx.$executeRaw`DELETE FROM "FollowUpChange" WHERE id = 'fu-a'`)).rejects.toThrow(/permission denied/);
    // A row can't name another workspace's company, even when it claims its own workspace.
    await expect(
      withTenant(A, (tx) => tx.followUpChange.create({ data: { workspaceId: "a", companyId: "co-b", changedById: "ownerA", toAt: new Date(), changedAt: new Date() } })),
    ).rejects.toThrow(/foreign key/i);
    expect(await ids(A)).toEqual(["fu-a"]);
    expect(await prisma.followUpChange.count()).toBe(0);
  });

  it("a contact can't point at another workspace's company", async () => {
    await expect(
      withTenant(A, (tx) => tx.contact.create({ data: { workspaceId: "a", companyId: "co-b", name: "Spy" } })),
    ).rejects.toThrow(/foreign key/i);
  });

  it("outreach can't use another workspace's company", async () => {
    await expect(
      withTenant(A, (tx) =>
        tx.outreach.create({ data: { workspaceId: "a", companyId: "co-b", senderId: "ownerA" } }),
      ),
    ).rejects.toThrow(/foreign key/i);
  });

  it("outreach can't use another workspace's template", async () => {
    await expect(
      withTenant(A, (tx) =>
        tx.outreach.create({ data: { workspaceId: "a", companyId: "co-a", senderId: "ownerA", templateId: "tp-b" } }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("outreach with no template, or its own workspace's template, is fine", async () => {
    await withTenant(A, async (tx) => {
      await tx.outreach.create({ data: { workspaceId: "a", companyId: "co-a", senderId: "ownerA" } });
      await tx.outreach.create({ data: { workspaceId: "a", companyId: "co-a", senderId: "ownerA", templateId: "tp-a" } });
    });
    expect((await visibleIds(A)).outreach).toHaveLength(3);
  });
});

describe("membership is checked by the database too", () => {
  it("someone who isn't a member sees nothing, even with the right workspace id", async () => {
    expect(await visibleIds({ userId: "ownerB", workspaceId: "a" })).toEqual(NOTHING);
  });

  it("an unknown user or workspace sees nothing", async () => {
    expect(await visibleIds({ userId: "nobody", workspaceId: "a" })).toEqual(NOTHING);
    expect(await visibleIds({ userId: "ownerA", workspaceId: "nope" })).toEqual(NOTHING);
  });

  it("a removed member loses access on their very next query", async () => {
    expect((await visibleIds(OFFICER_A)).companies).toEqual(["co-a"]);
    await prisma.membership.delete({ where: { id: "m-officerA" } });
    expect(await visibleIds(OFFICER_A)).toEqual(NOTHING);
  });

  it("a non-member can't write either", async () => {
    await expect(
      withTenant({ userId: "ownerB", workspaceId: "a" }, (tx) =>
        tx.company.create({ data: { workspaceId: "a", name: "Planted", nameKey: "planted" } }),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("withTenant itself", () => {
  it("rolls everything back if the work fails", async () => {
    await expect(
      withTenant(A, async (tx) => {
        await tx.company.create({ data: { id: "co-new", workspaceId: "a", name: "New", nameKey: "new" } });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect((await visibleIds(A)).companies).toEqual(["co-a"]);
  });

  it(`many workspaces at the same time each see only their own rows`, async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => visibleIds(i % 2 === 0 ? A : B)),
    );
    results.forEach((seen, i) => expect(seen.companies).toEqual([i % 2 === 0 ? "co-a" : "co-b"]));
  });

  it("leaves no workspace set on a connection once the transaction is over", async () => {
    await Promise.all(Array.from({ length: 10 }, () => visibleIds(A)));
    // More reads than the pool has connections, so every one that served a workspace is used again.
    const after = await Promise.all(Array.from({ length: 20 }, () => prisma.company.findMany({ select: { id: true } })));
    expect(after.flat()).toEqual([]);
  });

  it("treats an id with quotes and backslashes as text, and a nested call keeps its own workspace", async () => {
    for (const workspaceId of ["a', true); SELECT ('", "a\\' OR 1=1 --", "'"]) expect(await visibleIds({ userId: "ownerA", workspaceId })).toEqual(NOTHING);
    const [outer, inner] = await withTenant(A, async (tx) => {
      const other = await visibleIds(B);
      return [(await tx.company.findMany({ select: { id: true } })).map((c) => c.id), other.companies];
    });
    expect([outer, inner]).toEqual([["co-a"], ["co-b"]]);
  });

  it("sets the workspace for a serializable transaction too", async () => {
    const rows = await withTenant(A, (tx) => tx.company.findMany({ select: { id: true } }), { isolationLevel: "Serializable" });
    expect(rows.map((c) => c.id)).toEqual(["co-a"]);
  });

  it("deleting a workspace still removes its rows (cascades aren't blocked by row-level security)", async () => {
    await prisma.workspace.delete({ where: { id: "b" } });
    await prisma.membership.create({
      data: { id: "m-ownerA-b-check", workspaceId: "a", userId: "ownerB", role: "member", createdAt: new Date() },
    });
    // ownerB is now a member of "a" only; "b" and its rows are gone.
    expect(await visibleIds({ userId: "ownerB", workspaceId: "b" })).toEqual(NOTHING);
    expect((await visibleIds({ userId: "ownerB", workspaceId: "a" })).companies).toEqual(["co-a"]);
  });
});

describe("research tables", () => {
  // A source, a brief and a brief page in each workspace, written as its owner.
  async function seedResearch(tenant: Tenant, suffix: string) {
    await withTenant(tenant, async (tx) => {
      const { workspaceId, userId } = tenant;
      await tx.researchSource.create({ data: { id: `rs-${suffix}`, workspaceId, url: `https://${suffix}.example/`, label: suffix, addedById: userId } });
      await tx.companyBrief.create({ data: { id: `cb-${suffix}`, workspaceId, companyId: `co-${suffix}`, createdById: userId, status: "READY", brief: { items: [] } } });
      await tx.companyBriefPage.create({ data: { id: `cp-${suffix}`, workspaceId, briefId: `cb-${suffix}`, position: 1, url: `https://${suffix}.example/` } });
    });
  }
  const researchIds = (tenant: Tenant) =>
    withTenant(tenant, async (tx) => ({
      sources: (await tx.researchSource.findMany({ select: { id: true } })).map((r) => r.id),
      briefs: (await tx.companyBrief.findMany({ select: { id: true } })).map((r) => r.id),
      pages: (await tx.companyBriefPage.findMany({ select: { id: true } })).map((r) => r.id),
    }));

  beforeEach(async () => {
    await seedResearch(A, "a");
    await seedResearch(B, "b");
  });

  it("each workspace sees only its own sources, briefs and pages; outsiders and no tenant see nothing", async () => {
    expect(await researchIds(A)).toEqual({ sources: ["rs-a"], briefs: ["cb-a"], pages: ["cp-a"] });
    expect(await researchIds(OFFICER_A)).toEqual({ sources: ["rs-a"], briefs: ["cb-a"], pages: ["cp-a"] });
    expect(await researchIds(B)).toEqual({ sources: ["rs-b"], briefs: ["cb-b"], pages: ["cp-b"] });
    expect(await researchIds({ userId: "ownerB", workspaceId: "a" })).toEqual({ sources: [], briefs: [], pages: [] });
    expect(await prisma.researchSource.count()).toBe(0);
    expect(await prisma.companyBrief.count()).toBe(0);
    expect(await prisma.companyBriefPage.count()).toBe(0);
  });

  it("A can't change or remove B's rows", async () => {
    await withTenant(A, async (tx) => {
      expect((await tx.researchSource.updateMany({ where: { id: "rs-b" }, data: { url: "https://evil.example/" } })).count).toBe(0);
      expect((await tx.companyBrief.updateMany({ where: { id: "cb-b" }, data: { accepted: ["i1"] } })).count).toBe(0);
      expect((await tx.companyBriefPage.deleteMany({ where: { id: "cp-b" } })).count).toBe(0);
    });
    expect(await researchIds(B)).toEqual({ sources: ["rs-b"], briefs: ["cb-b"], pages: ["cp-b"] });
  });

  const plant: [string, (tx: Prisma.TransactionClient) => Promise<unknown>][] = [
    ["a source", (tx) => tx.researchSource.create({ data: { workspaceId: "b", url: "https://evil.example/", label: "x", addedById: "ownerA" } })],
    ["a brief", (tx) => tx.companyBrief.create({ data: { workspaceId: "b", companyId: "co-b", createdById: "ownerA", status: "READY", brief: {} } })],
    ["a brief page", (tx) => tx.companyBriefPage.create({ data: { workspaceId: "b", briefId: "cb-b", position: 2, url: "https://evil.example/" } })],
  ];
  test.for(plant)("A can't create %s in workspace B", async ([, create]) => {
    await expect(withTenant(A, create)).rejects.toThrow(/row-level security/);
    expect(await researchIds(B)).toEqual({ sources: ["rs-b"], briefs: ["cb-b"], pages: ["cp-b"] });
  });

  it("a brief can't point at another workspace's company, nor a page at another workspace's brief", async () => {
    await expect(
      withTenant(A, (tx) => tx.companyBrief.create({ data: { workspaceId: "a", companyId: "co-b", createdById: "ownerA", status: "READY", brief: {} } })),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      withTenant(A, (tx) => tx.companyBriefPage.create({ data: { workspaceId: "a", briefId: "cb-b", position: 2, url: "https://a.example/" } })),
    ).rejects.toThrow(/foreign key/i);
  });

  it("only owners may write sources, even inside their own workspace", async () => {
    await expect(
      withTenant(OFFICER_A, (tx) => tx.researchSource.create({ data: { workspaceId: "a", url: "https://evil.example/", label: "x", addedById: "officerA" } })),
    ).rejects.toThrow(/row-level security/);
    expect((await withTenant(OFFICER_A, (tx) => tx.researchSource.updateMany({ data: { archivedAt: new Date() } }))).count).toBe(0);
    expect((await withTenant(OFFICER_A, (tx) => tx.researchSource.deleteMany({}))).count).toBe(0);
    expect((await withTenant(A, (tx) => tx.researchSource.updateMany({ data: { label: "renamed" } }))).count).toBe(1);
  });
});

describe("Prospect Scout tables", () => {
  // A run, a run page and a candidate in each workspace, written as its owner.
  async function seedScout(tenant: Tenant, suffix: string) {
    await withTenant(tenant, async (tx) => {
      const { workspaceId, userId } = tenant;
      await tx.prospectRun.create({ data: { id: `pr-${suffix}`, workspaceId, createdById: userId, status: "READY", summary: {} } });
      await tx.prospectRunPage.create({ data: { id: `pp-${suffix}`, workspaceId, runId: `pr-${suffix}`, position: 1, lane: "PEER_SPONSORS", label: suffix, url: `https://${suffix}.example/` } });
      await tx.prospectCandidate.create({
        data: { id: `pc-${suffix}`, workspaceId, runId: `pr-${suffix}`, page: 1, name: `Acme ${suffix}`, nameKey: `acme ${suffix}`, lane: "PEER_SPONSORS", quote: `Acme ${suffix}` },
      });
    });
  }
  const scoutIds = (tenant: Tenant) =>
    withTenant(tenant, async (tx) => ({
      runs: (await tx.prospectRun.findMany({ select: { id: true } })).map((r) => r.id),
      pages: (await tx.prospectRunPage.findMany({ select: { id: true } })).map((r) => r.id),
      candidates: (await tx.prospectCandidate.findMany({ select: { id: true } })).map((r) => r.id),
    }));
  const OWN_A = { runs: ["pr-a"], pages: ["pp-a"], candidates: ["pc-a"] };
  const OWN_B = { runs: ["pr-b"], pages: ["pp-b"], candidates: ["pc-b"] };

  beforeEach(async () => {
    await seedScout(A, "a");
    await seedScout(B, "b");
  });

  it("each workspace sees only its own runs, pages and candidates; outsiders and no tenant see nothing", async () => {
    expect(await scoutIds(A)).toEqual(OWN_A);
    expect(await scoutIds(OFFICER_A)).toEqual(OWN_A);
    expect(await scoutIds(B)).toEqual(OWN_B);
    expect(await scoutIds({ userId: "ownerB", workspaceId: "a" })).toEqual({ runs: [], pages: [], candidates: [] });
    expect(await prisma.prospectRun.count()).toBe(0);
    expect(await prisma.prospectRunPage.count()).toBe(0);
    expect(await prisma.prospectCandidate.count()).toBe(0);
  });

  it("A can't change or remove B's rows", async () => {
    await withTenant(A, async (tx) => {
      expect((await tx.prospectRun.updateMany({ where: { id: "pr-b" }, data: { status: "FAILED" } })).count).toBe(0);
      expect((await tx.prospectRunPage.deleteMany({ where: { id: "pp-b" } })).count).toBe(0);
      expect((await tx.prospectCandidate.updateMany({ where: { id: "pc-b" }, data: { status: "SET_ASIDE" } })).count).toBe(0);
    });
    expect(await scoutIds(B)).toEqual(OWN_B);
  });

  const plant: [string, (tx: Prisma.TransactionClient) => Promise<unknown>][] = [
    ["a run", (tx) => tx.prospectRun.create({ data: { workspaceId: "b", createdById: "ownerA", status: "READY", summary: {} } })],
    ["a run page", (tx) => tx.prospectRunPage.create({ data: { workspaceId: "b", runId: "pr-b", position: 2, lane: "PEER_SPONSORS", label: "x", url: "https://evil.example/" } })],
    ["a candidate", (tx) => tx.prospectCandidate.create({ data: { workspaceId: "b", runId: "pr-b", page: 1, name: "Evil", nameKey: "evil", lane: "PEER_SPONSORS", quote: "Evil" } })],
  ];
  test.for(plant)("A can't create %s in workspace B", async ([, create]) => {
    await expect(withTenant(A, create)).rejects.toThrow(/row-level security/);
    expect(await scoutIds(B)).toEqual(OWN_B);
  });

  it("a page or candidate can't point at another workspace's run", async () => {
    await expect(
      withTenant(A, (tx) => tx.prospectRunPage.create({ data: { workspaceId: "a", runId: "pr-b", position: 2, lane: "PEER_SPONSORS", label: "x", url: "https://a.example/" } })),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      withTenant(A, (tx) => tx.prospectCandidate.create({ data: { workspaceId: "a", runId: "pr-b", page: 1, name: "Other", nameKey: "other", lane: "PEER_SPONSORS", quote: "Other" } })),
    ).rejects.toThrow(/foreign key/i);
  });

  it("only owners may write runs and run pages; an officer may decide a candidate", async () => {
    await expect(
      withTenant(OFFICER_A, (tx) => tx.prospectRun.create({ data: { workspaceId: "a", createdById: "officerA", status: "RUNNING", summary: {} } })),
    ).rejects.toThrow(/row-level security/);
    await expect(
      withTenant(OFFICER_A, (tx) => tx.prospectRunPage.create({ data: { workspaceId: "a", runId: "pr-a", position: 2, lane: "PEER_SPONSORS", label: "x", url: "https://a.example/" } })),
    ).rejects.toThrow(/row-level security/);
    expect((await withTenant(OFFICER_A, (tx) => tx.prospectRun.updateMany({ data: { status: "FAILED" } }))).count).toBe(0);
    expect((await withTenant(OFFICER_A, (tx) => tx.prospectRunPage.deleteMany({}))).count).toBe(0);
    expect((await withTenant(OFFICER_A, (tx) => tx.prospectCandidate.updateMany({ data: { status: "SET_ASIDE" } }))).count).toBe(1);
    expect((await withTenant(A, (tx) => tx.prospectRun.updateMany({ data: { status: "FAILED" } }))).count).toBe(1);
  });
});

describe("previous versions", () => {
  const versionIds = (tenant: Tenant) => withTenant(tenant, async (tx) => (await tx.previousVersion.findMany({ select: { id: true } })).map((r) => r.id));
  const slot = (workspaceId: string, companyId: string, extra: { contactId?: string; subjectId?: string; field: "NAME" | "INDUSTRY" | "WEBSITE" | "NOTES" | "EMAIL" | "TITLE"; replacedById?: string }) => ({
    workspaceId,
    companyId,
    contactId: extra.contactId ?? null,
    subjectId: extra.subjectId ?? extra.contactId ?? companyId,
    field: extra.field,
    value: "x",
    replacedById: extra.replacedById ?? "ownerA",
  });

  it("each workspace sees only its own slot; an officer sees the workspace's; outsiders and no tenant see none", async () => {
    expect(await versionIds(A)).toEqual(["pv-a"]);
    expect(await versionIds(OFFICER_A)).toEqual(["pv-a"]);
    expect(await versionIds(B)).toEqual(["pv-b"]);
    expect(await versionIds({ userId: "ownerB", workspaceId: "a" })).toEqual([]);
    expect(await prisma.previousVersion.count()).toBe(0);
  });

  it("A can't create one in workspace B, nor one that points at B's company", async () => {
    await expect(withTenant(A, (tx) => tx.previousVersion.create({ data: slot("b", "co-b", { field: "INDUSTRY" }) }))).rejects.toThrow(/row-level security/);
    await expect(withTenant(A, (tx) => tx.previousVersion.create({ data: slot("a", "co-b", { field: "INDUSTRY" }) }))).rejects.toThrow(/foreign key/i);
    expect(await versionIds(B)).toEqual(["pv-b"]);
  });

  it("a slot can only be added as oneself", async () => {
    await expect(withTenant(A, (tx) => tx.previousVersion.create({ data: slot("a", "co-a", { field: "INDUSTRY", replacedById: "officerA" }) }))).rejects.toThrow(/row-level security/);
  });

  it("A can't delete B's slot, and nobody can update one", async () => {
    expect((await withTenant(A, (tx) => tx.previousVersion.deleteMany({ where: { id: "pv-b" } }))).count).toBe(0);
    expect(await versionIds(B)).toEqual(["pv-b"]);
    await expect(withTenant(A, (tx) => tx.previousVersion.updateMany({ where: { id: "pv-a" }, data: { value: "changed" } }))).rejects.toThrow(/permission denied/);
  });

  it("a company slot of a contact field, and a contact slot whose subject is the company, are refused", async () => {
    await expect(withTenant(A, (tx) => tx.previousVersion.create({ data: slot("a", "co-a", { field: "EMAIL" }) }))).rejects.toThrow(/check constraint/);
    await expect(withTenant(A, (tx) => tx.previousVersion.create({ data: slot("a", "co-a", { contactId: "ct-a", subjectId: "co-a", field: "TITLE" }) }))).rejects.toThrow(/check constraint/);
    await expect(withTenant(A, (tx) => tx.previousVersion.create({ data: slot("a", "co-a", { contactId: "ct-a", field: "NOTES" }) }))).rejects.toThrow(/check constraint/);
  });

  it("deleting the contact removes its slot", async () => {
    await withTenant(A, (tx) => tx.previousVersion.create({ data: { id: "pv-contact", ...slot("a", "co-a", { contactId: "ct-a", field: "TITLE" }) } }));
    expect((await versionIds(A)).sort()).toEqual(["pv-a", "pv-contact"]);
    await withTenant(A, (tx) => tx.contact.deleteMany({ where: { id: "ct-a" } }));
    expect(await versionIds(A)).toEqual(["pv-a"]);
  });

  it("the cleanup function is SECURITY DEFINER, and the policy that lets the migration role use it names that role", async () => {
    // Locally and in CI the migration role is a superuser and bypasses row-level security. On Supabase it
    // may not, so the owner_purge_expired policy must be for the role that owns the function.
    const [check] = await prisma.$queryRaw<{ ok: boolean; definer: boolean }[]>`
      SELECT p.proowner = ANY(pol.polroles) AS ok, p.prosecdef AS definer
      FROM pg_proc p, pg_policy pol
      WHERE p.proname = 'purge_expired_previous_versions' AND pol.polname = 'owner_purge_expired'`;
    expect(check).toEqual({ ok: true, definer: true });
  });
});
