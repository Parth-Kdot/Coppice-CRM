import { afterAll, beforeEach, describe, expect, it, test } from "vitest";
import { findHeaderRow } from "@/lib/csv-header";
import { checkRows, guessMapping, notCompanyReason, parseCsv, previewImport, runImport, splitEmailCell } from "@/lib/csv";
import { prisma, withTenant, type Tenant } from "@/lib/db";
import { guessStage, statusKey } from "@/lib/import-stage";
import { stagesComingIn } from "@/lib/import-review";
import { importMappingSchema, type ImportMapping } from "@/lib/validation";
import { resetAndSeed } from "./helpers/seed";

// A sheet the way a real club keeps it: a title above the column names, nine columns, statuses in
// every spelling, the same company twice, bad emails, mixed dates, a total at the foot and the
// club's own name as a row. Real database as app_user.
const OWNER: Tenant = { userId: "ownerA", workspaceId: "a" };
const SHEET = [
  '"Sponsor Tracker 2025-26 (DO NOT EDIT - ask Sam)",,,,,,,,',
  ",,,,,,,,",
  " Org / Business ,Web Site,Sector,POC,E-mail Addr,Last Touch,Where we're at,$ Ask,Comments",
  'Acme Rocket Supply,www.acmerockets.example.com,Aerospace,Jamie Fox,jamie@acmerockets.example.com,3/14/2026,Emailed,"$1,500","Sent deck, waiting"',
  '"Delta Composites, Inc.",https://deltacomposites.example.com/,Materials,"O\'Neil, Pat",pat.oneil@deltacomposites.example.com,2026-02-01,REPLIED!!,2000,',
  "acme rocket supply ,acmerockets.example.com,aerospace,Jamie F.,JAMIE@ACMEROCKETS.EXAMPLE.COM,14 Mar 2026,contacted,,dupe row from Lee",
  "Blue Ridge Credit Union,blueridgecu.example.org,Banking,Morgan Lee,morgan.lee@blueridgecu,Jan 5,Committed \u2705,$500,paid in full",
  "Northwind Fasteners,ask Sam,Hardware,,not an email,13/02/2026,no response,,left voicemail",
  "Harbor Coffee,n/a,Food,Sam,sam@harborcoffee.example.com; orders@harborcoffee.example.com,2/30/2026,declined,0,said no",
  "Zephyr Avionics,zephyr.example.com,Aerospace,Ana,ana@zephyr.example.com,last week,in talks,,",
  "Quill Printing,quill.example.com,Printing,Riley,riley@quill.example.com,,Not contacted,,",
  'TOTAL,,,,,,,"$7,000",',
].join("\n");

const ok = <T>(result: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.data;
};
beforeEach(resetAndSeed);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("a real club's sheet, imported as it is", () => {
  it("finds the column names, reads every status, and suggests skipping only the duplicate and the total", async () => {
    const p = ok(await previewImport(OWNER, SHEET, null));
    expect(p).toMatchObject({ headerRow: 3, headerUnsure: false, above: ["Sponsor Tracker 2025-26 (DO NOT EDIT - ask Sam)"], nameAssumed: false, errors: [] });
    expect(p.mapping).toMatchObject({ name: 0, website: 1, industry: 2, contactName: 3, contactEmail: 4, stage: 6, notes: 8, moreNotes: [5, 7] });
    expect(Object.fromEntries(p.statuses.map((s) => [s.label, s.stage]))).toEqual({
      Emailed: "CONTACTED",
      "REPLIED!!": "REPLIED",
      contacted: "CONTACTED",
      "Committed \u2705": "COMMITTED",
      "no response": "CONTACTED",
      declined: "DECLINED",
      "in talks": "IN_CONVERSATION",
      "Not contacted": "NOT_CONTACTED",
    });
    expect(p.malformed).toEqual([{ row: 12, name: "TOTAL", reason: expect.stringMatching(/total/) }]);
    expect(p.defaultSkips).toEqual([6, 12]);
    expect(p.notImported).toEqual([]);
  });

  it("goes in with the follow-up date the importer sends, and every cell that had no field is in the notes", async () => {
    const p = ok(await previewImport(OWNER, SHEET, null));
    // What the page sends: followUpDays is a number of days, never a column (7 is also a column here).
    const sent = importMappingSchema.parse({ ...p.mapping, followUpDays: 7, closedConfirmed: true });
    expect(ok(await runImport(OWNER, SHEET, sent, p.defaultSkips, p.seen))).toEqual({
      imported: 7,
      skipped: 2,
      errored: 0,
      stages: { CONTACTED: 2, REPLIED: 1, COMMITTED: 1, DECLINED: 1, IN_CONVERSATION: 1, NOT_CONTACTED: 1 },
    });
    const rows = await withTenant(OWNER, (tx) => tx.company.findMany({ where: { workspaceId: "a" }, select: { name: true, website: true, notes: true, stage: true, nextFollowUpAt: true } }));
    const by = new Map(rows.map((r) => [r.name, r]));
    expect(by.get("Blue Ridge Credit Union")?.notes).toContain("E-mail Addr: morgan.lee@blueridgecu");
    expect(by.get("Northwind Fasteners")).toMatchObject({ website: null, stage: "CONTACTED" });
    for (const kept of ["Web Site: ask Sam", "E-mail Addr: not an email", "Last Touch: 13/02/2026"]) expect(by.get("Northwind Fasteners")?.notes).toContain(kept);
    expect(by.get("Harbor Coffee")).toMatchObject({ website: null, stage: "DECLINED", nextFollowUpAt: null });
    expect(by.get("Harbor Coffee")?.notes).not.toContain("n/a");
    expect(by.get("Zephyr Avionics")?.nextFollowUpAt).toBeInstanceOf(Date);
  });

  it("reads the columns again from a row the person points at", async () => {
    const p = ok(await previewImport(OWNER, SHEET, null, undefined, 1));
    expect(p).toMatchObject({ headerRow: 1, headerUnsure: false, above: [] });
    expect(p.mapping.headerRow).toBe(1);
    const back = ok(await previewImport(OWNER, SHEET, null, undefined, 3));
    expect(back.headers[0]).toBe("Org / Business");
    expect(ok(await runImport(OWNER, SHEET, { ...back.mapping, closedConfirmed: true }, back.defaultSkips, back.seen)).imported).toBe(7);
    expect(await previewImport(OWNER, SHEET, null, undefined, 2)).toEqual({ ok: false, error: "Row 2 is empty. Choose the row that holds your column names." });
  });

  it("a status column chosen by hand gets the same guesses, in the preview and the import", async () => {
    const mapping: ImportMapping = { name: 0, industry: null, website: null, notes: null, contactName: null, contactEmail: null, stage: 1 };
    const text = "Company,Zzz\nAcme,REPLIED!!\nBirch,in talks\n";
    expect(ok(await previewImport(OWNER, text, mapping)).mapping.stageValues).toEqual({ replied: "REPLIED", "in talks": "IN_CONVERSATION" });
    // Every value set back to Not contacted stays that way.
    expect(ok(await previewImport(OWNER, text, { ...mapping, stageValues: {} })).stageCounts).toEqual({});
    expect(ok(await runImport(OWNER, text, mapping, [], [])).stages).toEqual({ REPLIED: 1, IN_CONVERSATION: 1 });
  });
});

describe("the Committed and Declined rows to confirm", () => {
  const TWICE = "Company,Status,Notes\nAcme Robotics,emailed 2x,\nacme robotics,GAVE,\nBirch Labs,DNC,\n";

  it("counts only the rows coming in, and again when a duplicate is chosen the other way", async () => {
    const p = ok(await previewImport(OWNER, TWICE, null));
    expect(p.defaultSkips).toEqual([3]);
    expect(stagesComingIn(p, new Set(p.defaultSkips))).toEqual({ CONTACTED: [2], DECLINED: [4] });
    expect(stagesComingIn(p, new Set([2]))).toEqual({ COMMITTED: [3], DECLINED: [4] });
    expect(stagesComingIn(p, new Set([3, 4]))).toEqual({ CONTACTED: [2] });
    // The import writes the same.
    expect(ok(await runImport(OWNER, TWICE, { ...p.mapping, closedConfirmed: true }, p.defaultSkips, p.seen)).stages).toEqual({ CONTACTED: 1, DECLINED: 1 });
  });

  it("counts a row declined by the do-not-contact duplicate it is kept over", async () => {
    const text = "Company,Status,Notes\nAcme Robotics,emailed,\nAcme Robotics Inc,emailed,Do not contact again\n";
    const p = ok(await previewImport(OWNER, text, null));
    expect(stagesComingIn(p, new Set([3]))).toEqual({ DECLINED: [2] });
    expect(ok(await runImport(OWNER, text, { ...p.mapping, closedConfirmed: true }, [3], p.seen)).stages).toEqual({ DECLINED: 1 });
  });
});

describe("a status with no letters or digits", () => {
  const TEXT = "Company,Status\nAcme,emailed\nBirch,??\nCedar,-\nDogwood,\nElm,emailed\n";

  it("is a status to decide, and is refused until someone does; dashes and blanks are empty", async () => {
    const p = ok(await previewImport(OWNER, TEXT, null));
    expect(p.statuses.map(({ label, count, stage }) => ({ label, count, stage }))).toEqual([
      { label: "emailed", count: 2, stage: "CONTACTED" },
      { label: "??", count: 1, stage: null },
    ]);
    expect(await runImport(OWNER, TEXT, p.mapping, [], p.seen)).toEqual({ ok: false, error: "Choose a stage for every status first. Coppice couldn't read \u201c??\u201d." });
    const decided = importMappingSchema.parse({ ...p.mapping, stageValues: { ...p.mapping.stageValues, "??": "REPLIED" } });
    expect(ok(await runImport(OWNER, TEXT, decided, [], p.seen)).stages).toEqual({ CONTACTED: 2, REPLIED: 1, NOT_CONTACTED: 2 });
  });
  test.each([["??", "??"], ["...", "..."], ["!", "!"], ["\u2705", "\u2705"], ["--", ""], ["\u2014", ""], [" ", ""], ["sent??", "sent"]])("%s is kept as %j", (cell, key) => {
    expect(statusKey(cell)).toBe(key);
  });
});

describe("the mapping's numbers that are not columns", () => {
  const nine: ImportMapping = { name: 0, industry: 1, website: 2, notes: 3, contactName: 4, contactEmail: 5, stage: 6, moreNotes: [7, 8] };
  test.each([0, 3, 7, 14, 30])("followUpDays %i never counts as a column", (followUpDays) => {
    expect(importMappingSchema.safeParse({ ...nine, followUpDays, headerRow: 3 }).success).toBe(true);
  });
  it("a column used twice is still refused", () => {
    expect(importMappingSchema.safeParse({ ...nine, moreNotes: [6] }).success).toBe(false);
  });
});

describe("findHeaderRow", () => {
  test.each<[string, string[][], number]>([
    ["the first row when it is the header", [["Company", "Site"], ["Acme", "acme.com"]], 0],
    ["past a title and a note", [["Sponsors 26"], ["Updated", "3/2"], ["Company", "Email", "Status", "Notes"], ["A", "b", "c", "d"], ["A", "b", "c", "d"]], 2],
    ["one column of names", [["Company"], ["Acme"], ["Globex"]], 0],
    ["a header with only its first name filled in", [["Company", ""], ["Acme", "x"], ["Globex", "y"]], 0],
    ["a title as wide as its rows, when the real names are below", [["Spring", "2026", "drive"], ["Company", "Email", "Status"], ["Acme", "a@x.com", "sent"]], 1],
    ["nothing", [["", " "], [""]], -1],
  ])("%s", (_, rows, expected) => {
    expect(findHeaderRow(rows)).toBe(expected);
  });

  it("empty columns a spreadsheet adds at the end are left off; mostly nameless columns are flagged", () => {
    expect(ok(parseCsv("Company,Site,,,\nAcme,acme.com,,,\n")).headers).toEqual(["Company", "Site"]);
    expect(ok(parseCsv("Company,Site,,,\nAcme,acme.com,,,\n")).headerUnsure).toBe(false);
    expect(ok(parseCsv("Company,,,\nAcme,acme.com,x,y\n")).headerUnsure).toBe(true);
  });
});

describe("rows that aren't companies", () => {
  const headers = ["Company", "Website"];
  test.each(["TOTAL", "Total:", "Subtotal", "Sub-total", "Grand Total", "Total raised", "sum"])("%s is suggested as a skip", (name) => {
    expect(notCompanyReason([name], headers, name, "Club")).toMatch(/total/);
  });
  test.each(["Total Energies", "Total Wine & More", "Totally Spies", "Summit Labs", "Countrywide"])("%s is a company", (name) => {
    expect(notCompanyReason([name], headers, name, "Club")).toBeNull();
  });
  it("the column names again, and the club itself", () => {
    expect(notCompanyReason(["Company", "Website"], headers, "Company", "Club")).toMatch(/column names/);
    expect(notCompanyReason(["ridgeline  rocketry!"], headers, "ridgeline  rocketry!", "Ridgeline Rocketry")).toMatch(/your own workspace/);
  });
});

describe("status words", () => {
  test.each([
    ["not contacted", "NOT_CONTACTED"],
    ["Haven't emailed yet", "NOT_CONTACTED"],
    ["Need to email", "NOT_CONTACTED"],
    ["not confirmed", "IN_CONVERSATION"],
    ["Awaiting reply", "CONTACTED"],
    ["No replies", "CONTACTED"],
    ["Won't sponsor", "DECLINED"],
    ["Won", "COMMITTED"],
  ])("%s", (cell, stage) => {
    expect(guessStage(cell)).toBe(stage);
  });
  it("a column of US states is never read as a status", () => {
    const table = ok(parseCsv("Company,State\nAcme,New York\nBirch,Ohio\nCedar,Indiana\n"));
    expect(guessMapping(table.headers, table.rows).stage).toBeUndefined();
  });
});

test("finds the addresses in a cell, wherever they sit", () => {
  expect(splitEmailCell("Sam@Acme.com & jo@b.co.uk")).toEqual({ email: "Sam@Acme.com", rest: "Sam@Acme.com & jo@b.co.uk" });
  expect(splitEmailCell("write to (sam@acme.com).")).toEqual({ email: "sam@acme.com", rest: "write to (sam@acme.com)." });
  expect(splitEmailCell("sam@acme.com.")).toEqual({ email: "sam@acme.com", rest: "sam@acme.com." });
  expect(splitEmailCell("sam@acme")).toEqual({ email: "sam@acme", rest: null });
  expect(splitEmailCell("sam@.com")).toEqual({ email: "sam@.com", rest: null });
});

describe("huge cells can't hold up the server", () => {
  test.each([
    ["letters", "a".repeat(200_000)],
    ["at signs", "a@".repeat(100_000)],
    ["dots after an at sign", `a@${".".repeat(200_000)}@`],
    ["addresses that almost match", `${"!".repeat(64)}@${"!.".repeat(95)}`.repeat(800)],
    ["brackets", "(".repeat(200_000)],
    ["exclamation marks", `a${"!".repeat(200_000)}a`],
  ])("%s", (_, cell) => {
    const text = `${cell},${cell},Status\n${Array.from({ length: 10 }, () => `${cell},${cell},${cell}`).join("\n")}`;
    const started = performance.now();
    const table = ok(parseCsv(text));
    expect(table.headers.every((h) => h.length <= 204)).toBe(true);
    ok(checkRows(table, guessMapping(table.headers, table.rows)));
    splitEmailCell(cell.slice(0, 20_000));
    statusKey(cell);
    expect(performance.now() - started).toBeLessThan(2500);
  });
});
