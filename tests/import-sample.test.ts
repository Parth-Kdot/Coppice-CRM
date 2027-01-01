import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { previewImport as previewAction, removeSampleCompanies, runImport as runAction } from "@/app/(app)/[workspaceId]/import/actions";
import { createCompany } from "@/lib/companies";
import { parseCsv, type ImportPreview } from "@/lib/csv";
import { prisma, withTenant } from "@/lib/db";
import { createDemoWorkspace, DEMO_EMAIL_DOMAIN, DEMO_REFUSAL, DEMO_SLUG_PREFIX } from "@/lib/demo/create";
import { samplesRemoved } from "@/lib/import-sample-server";
import { LEGACY_SAMPLE_NOTE, SAMPLE_COUNT, SAMPLE_CSV, SAMPLE_NAMES, SAMPLE_NOTE } from "@/lib/import-sample";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// The sample sheet (lib/import-sample.ts): the first-run page's "Try it with 10 sample companies"
// and the demo's "Use a sample sheet" both go through the normal import actions with sample=1.

async function clearDemos() {
  await prisma.workspace.deleteMany({ where: { slug: { startsWith: DEMO_SLUG_PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } });
}

beforeEach(async () => {
  await resetAndSeed();
  await clearDemos();
});
afterAll(async () => {
  await clearDemos();
  await prisma.$disconnect();
});

const ok = <T>(result: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.data;
};
const form = (fields: Record<string, string | File>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const csvFile = (text: string) => new File([text], "list.csv", { type: "text/csv" });
const runForm = (workspaceId: string, preview: ImportPreview, extra: Record<string, string | File>) =>
  form({ workspaceId, mapping: JSON.stringify(preview.mapping), skip: JSON.stringify(preview.defaultSkips), seen: JSON.stringify(preview.seen), ...extra });

describe("the sample sheet", () => {
  it("is ten made-up companies, every one marked as a sample and on example.com", () => {
    expect(SAMPLE_NAMES).toHaveLength(SAMPLE_COUNT);
    expect(SAMPLE_COUNT).toBe(10);
    const lines = SAMPLE_CSV.trim().split("\n").slice(1);
    expect(lines).toHaveLength(10);
    for (const line of lines) {
      expect(line).toContain(SAMPLE_NOTE);
      for (const address of line.match(/[\w.-]+\.[a-z]+(?=,|$)/g) ?? []) expect(address).toMatch(/example\.com$/);
    }
    // The marker closes each note, so a row on the queue or board leads with what differs.
    const table = parseCsv(SAMPLE_CSV);
    if (!table.ok) throw new Error(table.error);
    const notes = table.data.rows.map((r) => r.cells[3]);
    expect(notes).toHaveLength(10);
    for (const note of notes) {
      expect(note.endsWith(` ${SAMPLE_NOTE}`)).toBe(true);
      expect(note.startsWith(SAMPLE_NOTE)).toBe(false);
    }
  });

  it("imports in a demo copy, which still refuses any file of the visitor's own", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const { workspaceId, userId } = copy;
    const as = <T>(run: () => Promise<T>) => asUser(userId, run);

    // Whatever file comes with sample=1, the server reads its own sheet.
    const preview = ok(await as(() => previewAction(null, form({ workspaceId, file: csvFile("name\nSomething else\n"), sample: "1" }))));
    expect(preview.rowCount).toBe(10);
    // One sample row shares its name with a demo company, so the demo's review has a duplicate to show.
    expect(preview.groups).toHaveLength(1);
    expect(preview.defaultSkips).toHaveLength(1);

    const result = ok(await as(() => runAction(null, runForm(workspaceId, preview, { file: csvFile("name\nSomething else\n"), sample: "1" }))));
    expect(result).toEqual({ imported: 9, skipped: 1, errored: 0, stages: { NOT_CONTACTED: 6, CONTACTED: 2, REPLIED: 1 } });

    // Without the flag (or with any other value), a file of their own is still refused.
    expect(await as(() => previewAction(null, form({ workspaceId, file: csvFile("name\nAcme\n") })))).toEqual({ ok: false, error: DEMO_REFUSAL });
    expect(await as(() => previewAction(null, form({ workspaceId, file: csvFile("name\nAcme\n"), sample: "yes" })))).toEqual({ ok: false, error: DEMO_REFUSAL });
    expect(await as(() => runAction(null, runForm(workspaceId, preview, { file: csvFile(SAMPLE_CSV) })))).toEqual({ ok: false, error: DEMO_REFUSAL });
  });

  it("imports into a real workspace, and Remove archives only the samples", async () => {
    const OWNER = { userId: "ownerA", workspaceId: "a" };
    // A real company that happens to share a sample's name is left alone: its notes aren't the sample's.
    const real = await createCompany(OWNER, { name: "Harborline Tools", notes: "Our own contact, met at the expo." });
    if (real.status !== "saved") throw new Error("seed");

    const preview = ok(await asUser("ownerA", () => previewAction(null, form({ workspaceId: "a", file: csvFile(SAMPLE_CSV), sample: "1" }))));
    // Harborline matches the real one: suggested as a skip, like any duplicate.
    expect(ok(await asUser("ownerA", () => runAction(null, runForm("a", preview, { file: csvFile(SAMPLE_CSV), sample: "1" }))))).toMatchObject({ imported: 9, skipped: 1 });

    // Two of the samples under way came in (Harborline was skipped): claimed by the importer and due.
    const underWay = await withTenant(OWNER, (tx) =>
      tx.company.findMany({ where: { workspaceId: "a", notes: { endsWith: SAMPLE_NOTE }, claimedById: { not: null } }, select: { name: true, stage: true, claimedById: true, lastContactedAt: true, nextFollowUpAt: true }, orderBy: { name: "asc" } }),
    );
    expect(underWay.map((c) => [c.name, c.stage, c.claimedById])).toEqual([
      ["Kestrel Battery Labs", "REPLIED", "ownerA"],
      ["Lakeshore Print Shop", "CONTACTED", "ownerA"],
    ]);
    const now = Date.now();
    for (const c of underWay) {
      expect(c.nextFollowUpAt!.getTime()).toBeLessThanOrEqual(now);
      expect(c.lastContactedAt!.getTime()).toBeLessThan(c.nextFollowUpAt!.getTime());
    }
    // The real company of the same name was not claimed or moved on.
    expect(await withTenant(OWNER, (tx) => tx.company.findFirst({ where: { workspaceId: "a", id: real.companyId }, select: { stage: true, claimedById: true } }))).toEqual({ stage: "NOT_CONTACTED", claimedById: null });

    expect(await samplesRemoved(OWNER)).toBe(false);
    // Officers may remove them too, under the same rule as Archive: the owner's two claims stay.
    expect(await asUser("officerA", () => removeSampleCompanies("a"))).toEqual({ ok: true, data: { archived: 7, kept: 2 } });
    expect(await asUser("ownerA", () => removeSampleCompanies("a"))).toEqual({ ok: true, data: { archived: 2, kept: 0 } });
    // So an empty workspace no longer offers them, and another club is not affected.
    expect(await samplesRemoved(OWNER)).toBe(true);
    expect(await samplesRemoved({ userId: "ownerB", workspaceId: "b" })).toBe(false);
    const left = await withTenant(OWNER, (tx) =>
      tx.company.findMany({ where: { workspaceId: "a", name: { in: [...SAMPLE_NAMES] } }, select: { name: true, archivedAt: true } }),
    );
    expect(left.filter((c) => c.archivedAt === null).map((c) => c.name)).toEqual(["Harborline Tools"]);
    expect(await asUser("officerA", () => removeSampleCompanies("a"))).toEqual({ ok: true, data: { archived: 0, kept: 0 } });
  });

  it("Remove also finds samples imported with the old leading marker, and leaves rewritten ones", async () => {
    const OWNER = { userId: "ownerA", workspaceId: "a" };
    const legacy = await createCompany(OWNER, { name: "Kestrel Battery Labs", notes: `${LEGACY_SAMPLE_NOTE} Runs a student design award in the spring.` });
    const current = await createCompany(OWNER, { name: "Pinecrest Credit Union", notes: `Funds local student groups each fall. ${SAMPLE_NOTE}` });
    // Made their own: the marker is no longer at the end of the note.
    const rewritten = await createCompany(OWNER, { name: "Tidewater Composites", notes: `${SAMPLE_NOTE} Met their buyer at the expo.` });
    for (const made of [legacy, current, rewritten]) if (made.status !== "saved") throw new Error("seed");

    expect(await asUser("ownerA", () => removeSampleCompanies("a"))).toEqual({ ok: true, data: { archived: 2, kept: 0 } });
    const left = await withTenant(OWNER, (tx) =>
      tx.company.findMany({ where: { workspaceId: "a", name: { in: [...SAMPLE_NAMES] }, archivedAt: null }, select: { name: true } }),
    );
    expect(left.map((c) => c.name)).toEqual(["Tidewater Composites"]);
  });

  it("refuses Remove for someone outside the workspace", async () => {
    expect(await asUser("ownerB", () => removeSampleCompanies("a"))).toMatchObject({ ok: false });
  });
});
