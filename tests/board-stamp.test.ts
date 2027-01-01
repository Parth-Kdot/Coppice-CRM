import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/workspaces/[workspaceId]/board-stamp/route";
import { getBoard } from "@/lib/board";
import { claimCompany, releaseMarkedClaims } from "@/lib/claims";
import { prisma, withTenant, type Tenant } from "@/lib/db";
import { getQueueHome } from "@/lib/queue";
import { boardFiltersSchema } from "@/lib/validation";
import { asUser, signedOut } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));

// The "anything changed?" an open board or queue asks every 20 seconds.
const OWNER: Tenant = { userId: "ownerA", workspaceId: "a" };
const OFFICER: Tenant = { userId: "officerA", workspaceId: "a" };
const ask = (workspaceId: string) => GET(new Request("http://localhost:3000/"), { params: Promise.resolve({ workspaceId }) });
const stamp = async () => ((await (await asUser("ownerA", () => ask("a"))).json()) as { stamp: string }).stamp;
const add = (tenant: Tenant, id: string) =>
  withTenant(tenant, (tx) => tx.company.create({ data: { id, workspaceId: tenant.workspaceId, name: id, nameKey: id } }));

beforeEach(async () => {
  await resetAndSeed();
  await add(OWNER, "co-stamp");
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("the board's stamp", () => {
  it("is the one the board and the queue were made with, and stays while nothing changes", async () => {
    const now = await stamp();
    expect((await getBoard(OWNER, boardFiltersSchema.parse({}))).stamp).toBe(now);
    expect((await getQueueHome(OFFICER)).stamp).toBe(now);
    expect(await stamp()).toBe(now);
  });

  it("changes with a claim, a claim given back by someone leaving, a stage and a new company", async () => {
    const seen = [await stamp()];
    const changed = async () => {
      const now = await stamp();
      expect(seen).not.toContain(now);
      seen.push(now);
    };
    await claimCompany(OFFICER, "co-stamp");
    await changed();
    await withTenant(OWNER, (tx) => tx.membership.updateMany({ where: { workspaceId: "a", userId: "officerA" }, data: { departingAt: new Date() } }));
    expect((await releaseMarkedClaims(OWNER)).released).toHaveLength(1);
    await changed();
    await withTenant(OWNER, (tx) => tx.company.update({ where: { id: "co-stamp" }, data: { stage: "REPLIED" } }));
    await changed();
    await add(OWNER, "co-stamp-2");
    await changed();
  });

  it("says nothing about another workspace, and is never cached", async () => {
    const before = await stamp();
    await add({ userId: "ownerB", workspaceId: "b" }, "co-other");
    expect(await stamp()).toBe(before);
    const refused = await asUser("ownerB", () => ask("a"));
    expect(refused.status).toBe(404);
    expect(refused.headers.get("cache-control")).toBe("no-store");
    await expect(signedOut(() => ask("a"))).rejects.toThrow("NEXT_REDIRECT");
    expect((await asUser("ownerA", () => ask("x".repeat(500)))).status).toBe(400);
  });
});
