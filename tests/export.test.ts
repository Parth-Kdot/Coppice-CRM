import Papa from "papaparse";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/workspaces/[workspaceId]/export/route";
import { prisma, withTenant } from "@/lib/db";
import { EXPORT_PAGE } from "@/lib/export";
import { WRITE_LIMITS } from "@/lib/write-limits";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));

const A = { userId: "ownerA", workspaceId: "a" };
const get = (userId: string, workspaceId: string, what: string) =>
  asUser(userId, () => GET(new Request(`http://localhost:3000/api/workspaces/${workspaceId}/export?what=${what}`), { params: Promise.resolve({ workspaceId }) }));
const rowsOf = async (response: Response) => Papa.parse<Record<string, string>>((await response.text()).replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: true }).data;

beforeEach(async () => {
  await resetAndSeed();
  await withTenant(A, async (tx) => {
    const acme = await tx.company.create({
      data: {
        workspaceId: "a",
        name: "=HYPERLINK(\"http://evil\")",
        nameKey: "acme",
        notes: 'Line one\n"quoted", and more',
        archivedAt: new Date("2026-11-02T17:00:00Z"),
      },
    });
    await tx.contact.create({ data: { workspaceId: "a", companyId: acme.id, name: "Zoë Ünal", email: "@sum", title: "-1" } });
    await tx.outreach.create({ data: { workspaceId: "a", companyId: acme.id, senderId: "officerA", note: "+1 765", sentAt: new Date("2026-11-03T04:30:00Z"), gotReply: true } });
  });
  await withTenant({ userId: "ownerB", workspaceId: "b" }, (tx) => tx.company.create({ data: { workspaceId: "b", name: "Other club", nameKey: "other club" } }));
});
afterAll(() => prisma.$disconnect());

describe("the owner's CSV export", () => {
  it("gives an owner every row, with formulas defused, accents and line breaks kept", async () => {
    const response = await get("ownerA", "a", "companies");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="org-a-companies-\d{4}-\d\d-\d\d\.csv"$/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await rowsOf(response)).toEqual([
      expect.objectContaining({ Name: "'=HYPERLINK(\"http://evil\")", Notes: 'Line one\n"quoted", and more', Stage: "Not contacted", Archived: "2026-11-02" }),
    ]);
    expect(await rowsOf(await get("ownerA", "a", "contacts"))).toEqual([expect.objectContaining({ Name: "Zoë Ünal", Email: "'@sum", Title: "'-1" })]);
    expect(await rowsOf(await get("ownerA", "a", "outreach"))).toEqual([
      expect.objectContaining({ By: "officerA", Sent: "2026-11-02", Note: "'+1 765", "Got a reply": "Yes", "Logged by an agent": "No" }),
    ]);
  });

  it("carries on past one page of rows without losing or repeating any", async () => {
    await withTenant(A, (tx) =>
      tx.company.createMany({ data: Array.from({ length: EXPORT_PAGE * 2 - 1 }, (_, i) => ({ workspaceId: "a", name: `Company ${i}`, nameKey: `company ${i}` })) }),
    );
    const names = (await rowsOf(await get("ownerA", "a", "companies"))).map((r) => r.Name);
    expect(names).toHaveLength(EXPORT_PAGE * 2);
    expect(new Set(names).size).toBe(EXPORT_PAGE * 2);
  });

  it("answers 404 to an officer and to another club, and 400 to a file that isn't one", async () => {
    expect((await get("officerA", "a", "contacts")).status).toBe(404);
    expect((await get("ownerB", "a", "contacts")).status).toBe(404);
    expect((await get("ownerA", "a", "members")).status).toBe(400);
  });

  it("stops someone who downloads in a loop", async () => {
    for (let i = 0; i < WRITE_LIMITS.export; i++) expect((await get("ownerA", "a", "contacts")).status).toBe(200);
    const response = await get("ownerA", "a", "contacts");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
  });
});
