import { afterAll, beforeEach, describe, expect, it, test } from "vitest";
import { guessMapping, parseCsv, previewImport, runImport } from "@/lib/csv";
import { isTabbed, parseTabbed } from "@/lib/csv-rows";
import { prisma, withTenant } from "@/lib/db";
import type { ActionResult } from "@/lib/validation";
import { resetAndSeed } from "./helpers/seed";

// A student club's messy tracker, and the same cells copied from the sheet: nothing its status column
// or notes say is filed silently, and a do-not-contact line is never lost.
const OWNER = { userId: "ownerA", workspaceId: "a" };
const HEAD = ["#", "Sponsor", "Type", "Point of Contact", "E-mail", "Web", "Progress?", "Ask / Notes"];
const ROWS = [
  ["1", "Northwind Aerospace, Inc.", "Aerospace", "Hannah", "h@northwind.example", "northwind.example", "GAVE $$ ✅", "$2,500 last yr"],
  ["2", "Cafe Lumiere", "Food", "", "", "cafelumiere.example", "said no :(", '"maybe next year" - try Aug'],
  ["3", "3M", "Materials", "", "", "3m.example", "mtg scheduled", "Zoom on the 22nd"],
  HEAD,
  ["4", "Northwind Aerospace", "Aerospace", "", "", "", "DNC - per advisor", "do not contact per Dr. K"],
  ["5", "Blue Heron", "Bank", "", "", "blueheron.example", "see Ben", ""],
  ["6", "Tessellate", "Composites", "", "", "tessellate.example", "", "never call them again"],
];
const csvOf = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(",")).join("\n");
const SHEET = csvOf([HEAD, ...ROWS]);
const ok = <T>(result: ActionResult<T>): T => {
  if (!result.ok) throw new Error(result.error);
  return result.data;
};

beforeEach(resetAndSeed);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("cells copied from a sheet", () => {
  it("reads cells wrapped in quote marks, and leaves other quote marks as text", () => {
    // Google Sheets and Excel: a cell with a line break is wrapped, and quote marks in it are doubled.
    expect(parseTabbed('A\t"line one\nsaid ""hi"""\tz\r\nB\t"maybe next year" - try Aug\t5" pipe\n')).toEqual([["A", 'line one\nsaid "hi"', "z"], ["B", '"maybe next year" - try Aug', '5" pipe'], [""]]);
    expect(parseTabbed('A\t"never closed\nB\tx')).toEqual([["A", '"never closed'], ["B", "x"]]);
    // A program that wraps every cell holding a quote mark reads the same.
    expect(parseTabbed('B\t"""maybe next year"" - try Aug"')).toEqual([["B", '"maybe next year" - try Aug']]);
  });

  it("knows copied cells from a file", () => {
    expect(isTabbed("Name\tNotes\nAcme\tx")).toBe(true);
    expect(isTabbed("Name,Notes\nAcme,a\tb\nGlobex,y")).toBe(false);
    expect(isTabbed("Name\nAcme")).toBe(false);
  });

  it("gives the same table as the file", () => {
    const pasted = [HEAD, ...ROWS].map((r) => r.join("\t")).join("\n");
    expect(ok(parseCsv(pasted))).toEqual(ok(parseCsv(SHEET)));
  });

  it("many lone quote marks can't hold up the server", () => {
    const started = performance.now();
    parseTabbed(Array.from({ length: 200_000 }, () => '"a').join("\t"));
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("guessing the columns", () => {
  it("reads Web and Type, and leaves the row numbers out of the notes", () => {
    const { headers, rows } = ok(parseCsv(SHEET));
    expect(guessMapping(headers, rows)).toMatchObject({ name: 1, industry: 2, contactName: 3, contactEmail: 4, website: 5, stage: 6, notes: 7 });
    expect(guessMapping(headers, rows).moreNotes).toBeUndefined();
  });

  it("finds a column of web addresses under any header, and keeps a column of amounts", () => {
    const { headers, rows } = ok(parseCsv("Company,Where,Amount\nAcme,acme.com,500\nBirch,www.birch.org/about,250\nCedar,,100\n"));
    expect(guessMapping(headers, rows)).toMatchObject({ website: 1, moreNotes: [2] });
  });

  it("reads a Status column even when it knows none of its words", () => {
    const { headers, rows } = ok(parseCsv("Company,Status\nAcme,see Ben\nBirch,Q3\n"));
    expect(guessMapping(headers, rows)).toMatchObject({ stage: 1, stageValues: {} });
  });
});

describe("statuses and do-not-contact rows", () => {
  it("suggests a stage, holds the ones it can't read, and leaves the repeated header out", async () => {
    const p = ok(await previewImport(OWNER, SHEET, null));
    expect(Object.fromEntries(p.statuses.filter((s) => !s.aside).map((s) => [s.label, s.stage]))).toEqual({
      "GAVE $$ ✅": "COMMITTED",
      "said no :(": "DECLINED",
      "mtg scheduled": "IN_CONVERSATION",
      "DNC - per advisor": "DECLINED",
      "see Ben": null,
    });
    expect(p.statuses.filter((s) => s.aside)).toMatchObject([{ label: "Progress?", rows: [5] }]);
    expect(await runImport(OWNER, SHEET, { ...p.mapping, closedConfirmed: true }, p.defaultSkips, p.seen)).toEqual({ ok: false, error: "Choose a stage for every status first. Coppice couldn't read “see Ben”." });
    const decided = { ...p.mapping, stageValues: { ...p.mapping.stageValues, "see ben": "NOT_CONTACTED" as const }, closedConfirmed: true };
    expect(ok(await runImport(OWNER, SHEET, decided, p.defaultSkips, p.seen)).stages).toEqual({ COMMITTED: 1, DECLINED: 2, IN_CONVERSATION: 1, NOT_CONTACTED: 1 });
    const companies = await withTenant(OWNER, (tx) => tx.company.findMany({ where: { workspaceId: "a", name: { in: ["Northwind Aerospace, Inc.", "Tessellate"] } }, select: { name: true, stage: true, notes: true }, orderBy: { name: "asc" } }));
    // The duplicate's warning went onto the row that was kept; a note alone is enough to Decline.
    expect(companies[0].notes).toContain("Row 6 of the sheet, skipped as a duplicate, says: Progress?: DNC - per advisor. Ask / Notes: do not contact per Dr. K");
    expect(companies[1]).toMatchObject({ name: "Tessellate", stage: "DECLINED" });
  });

  it("declines the kept duplicate when it would still be open to claim", async () => {
    const text = "Company,Notes\nAcme,nice people\nAcme Inc,do not contact\n";
    const p = ok(await previewImport(OWNER, text, null));
    expect(p.doNotContact).toEqual([{ row: 3, name: "Acme Inc", says: "Notes: do not contact" }]);
    expect(p.details).toMatchObject([{ row: 2, notes: "nice people", doNotContact: false }, { row: 3, doNotContact: true }]);
    expect(ok(await runImport(OWNER, text, { ...p.mapping, closedConfirmed: true }, [3], p.seen)).stages).toEqual({ DECLINED: 1 });
  });

  it("carries it between names where one is inside the other too", async () => {
    const text = "Company,Notes\nAvum,nice people\nAvum Space,do not contact\n";
    const p = ok(await previewImport(OWNER, text, null));
    expect(p.contained).toHaveLength(1);
    await runImport(OWNER, text, { ...p.mapping, closedConfirmed: true }, [3], p.seen);
    expect(await withTenant(OWNER, (tx) => tx.company.findFirst({ where: { workspaceId: "a", name: "Avum" }, select: { stage: true, notes: true } }))).toEqual({
      stage: "DECLINED",
      notes: "nice people\nRow 3 of the sheet, skipped as a duplicate, says: Notes: do not contact",
    });
  });

  test.for([[undefined, "DECLINED"], [true, "NOT_CONTACTED"]] as const)("keepDoNotContact %s imports them as %s", async ([keepDoNotContact, stage]) => {
    const text = "Company,Notes\nTessellate,never call them again\n";
    const p = ok(await previewImport(OWNER, text, null));
    expect(ok(await runImport(OWNER, text, { ...p.mapping, keepDoNotContact, closedConfirmed: true }, [], [])).stages).toEqual({ [stage]: 1 });
  });
});
