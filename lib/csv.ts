import { randomUUID } from "node:crypto";
import Papa from "papaparse";
import type { Prisma, Stage } from "@/generated/prisma/client";
import type { ContactFields, CompanyFields } from "@/lib/companies";
import { advisoryXactLock, withTenant, type Tenant } from "@/lib/db";
import { blankRow, findHeaderRow } from "@/lib/csv-header";
import { findContained, loadSavedNames, type NameLookalike } from "@/lib/csv-contained";
import { carriedStage, declinesTheKept, mergeGroups, previewSources } from "@/lib/import-review";
import { sheetRows } from "@/lib/csv-rows";
import { findDoNotContact, LOOSE_STATUS_HEADER, STATUS_HEADER, STATUS_VALUES_MAX, statusKey, statusValues, type StatusValue } from "@/lib/import-stage";
import { COMPANY_LIMITS, type ImportField } from "@/lib/limits";
import { domainKey, emailDomainTypo, groupLookAlikes, nameKey, orderedPair, type MatchReason } from "@/lib/duplicates";
import { nameFromEmail } from "@/lib/placeholders";
import { dbNow } from "@/lib/claims";
import { addDays } from "@/lib/dates";
import { datesOf } from "@/lib/workspace-row";
import { checkCompanyRoom } from "@/lib/write-limits";
import {
  companyFieldsSchema,
  contactFieldsSchema,
  IMPORT_FIELDS,
  IMPORT_MAX_COLUMNS,
  IMPORT_MAX_ROWS,
  type ActionResult,
  type ImportMapping,
} from "@/lib/validation";

// CSV import. The server is the source of truth: the browser parses the file only
// to show it quickly, and every step here parses the same file again, checks every row with the
// same rules as the Add company form, and finds duplicates again. Nothing is merged or skipped
// silently: rows with errors are reported, and look-alikes are shown for a person to decide.

type Tx = Prisma.TransactionClient;

// headerRow: the spreadsheet row the column names were read from. above: what the rows over it said
// (a title, a note to the team), which is never imported. top: the sheet's first rows as they are,
// for a person to point at the right one.
export type Table = {
  headers: string[];
  rows: { row: number; cells: string[] }[];
  headerRow: number;
  above: string[];
  // Most of the columns with something in them had no name of their own, so the row is probably not
  // the header.
  headerUnsure: boolean;
  top: { row: number; cells: string[] }[];
};

// Cells are cut to this before any pattern runs over them, so one huge cell can't hold up the server.
// Nothing is lost quietly: every field's own limit (5,000 characters for notes) is far below it, so
// the row already says its cell is too long.
const CELL_MAX = 20_000;
const HEADER_MAX = 200;
const TOP_ROWS = 8;
const TOP_CELL_MAX = 60;
const TOP_COLUMNS = 12;

// A quote mark opened and never closed: everything after it reads as one cell, so the file can't
// be split into rows past that point. The row is named by its company, since a text editor counts
// lines and an earlier cell with a line break in it makes the two counts differ.
export const unclosedQuote = (row: number, name = "") =>
  `Row ${row}${name ? ` (${name})` : ""} has a quote mark (") that opens but never closes, so Coppice can't tell where that row ends. Find that cell in your sheet, delete the " or add the closing one, then export the file or copy the cells again. If the sheet looks fine, open the .csv in a text editor and search for ${name ? `“${name}”` : "the quote mark"}.`;
const NOT_UTF8 = "This file isn't UTF-8 text. In Excel choose CSV UTF-8; in Google Sheets, File, Download, Comma-separated values.";
const short = (cell: string, max: number) => (cell.length > max ? `${cell.slice(0, max - 1).trimEnd()}\u2026` : cell);

// Parses CSV text into headers and rows. `row` is the spreadsheet row number, so messages match what
// people see in Google Sheets or Excel. Handles a byte-order mark, Windows line endings, quoted
// commas and line breaks, blank lines, and a title or blank rows above the column names
// (lib/csv-header.ts); refuses broken quoting. `headerRow`: the row a person said holds the column
// names, instead of the one code finds.
export function parseCsv(text: string, headerRow?: number): ActionResult<Table> {
  // A NUL character means binary or UTF-16 text read the wrong way; Postgres would refuse it.
  if (text.includes("\u0000")) return { ok: false, error: NOT_UTF8 };
  const parsed = sheetRows(Papa, text);
  if (parsed.quoteErrorAt !== null) {
    // The row can't be skipped alone: an open quote swallows every line after it, so where it ends is lost.
    const at = parsed.quoteErrorAt;
    const before = parsed.data.slice(0, at);
    const header = before[headerRow === undefined ? findHeaderRow(before) : headerRow - 1] ?? [];
    const name = (parsed.data[at]?.[header.length > 0 ? guessMapping(header).name : 0] ?? "").trim();
    return { ok: false, error: unclosedQuote(at + 1, /[\n"]/.test(name) ? "" : short(name, 80)) };
  }
  const headerIndex = headerRow === undefined ? findHeaderRow(parsed.data) : headerRow - 1;
  if (headerIndex < 0) return { ok: false, error: "The file needs a header row with column names." };
  if (!parsed.data[headerIndex] || blankRow(parsed.data[headerIndex])) return { ok: false, error: `Row ${headerIndex + 1} is empty. Choose the row that holds your column names.` };
  const raw = parsed.data[headerIndex];
  // A spreadsheet often exports empty columns at the end ("Acme,,,,"): they are left off.
  const lastUsed = (cells: string[]) => cells.findLastIndex((c) => c.trim() !== "");
  const width = Math.min(raw.length, parsed.data.slice(headerIndex).reduce((most, cells) => Math.max(most, lastUsed(cells) + 1), 1));
  const headerCells = raw.slice(0, width);
  if (headerCells.length > IMPORT_MAX_COLUMNS) return { ok: false, error: `The file has more than ${IMPORT_MAX_COLUMNS} columns.` };

  // Blank headers get a name, and repeated ones a number, so every column can be told apart.
  const seen = new Map<string, number>();
  const headers = headerCells.map((h, i) => {
    const base = short(h.trim(), HEADER_MAX) || `Column ${i + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });

  const rows = parsed.data
    .slice(headerIndex + 1)
    .map((cells, i) => ({ row: headerIndex + i + 2, cells: (cells.length <= raw.length ? cells.slice(0, width) : cells).map(cleanCell) }))
    .filter((r) => !blankRow(r.cells));
  if (rows.length === 0) return { ok: false, error: "The file has no rows under its header." };
  if (rows.length > IMPORT_MAX_ROWS) {
    return { ok: false, error: `The file has ${rows.length} rows; the limit is ${IMPORT_MAX_ROWS}. Split it into smaller files.` };
  }

  const shownRows = parsed.data.map((cells, i) => ({ row: i + 1, cells })).filter((r) => !blankRow(r.cells));
  const nameless = headerCells.filter((h) => h.trim() === "").length;
  return {
    ok: true,
    data: {
      headers,
      rows,
      headerRow: headerIndex + 1,
      above: shownRows.filter((r) => r.row <= headerIndex).map((r) => short(r.cells.filter((c) => c.trim()).join(", ").replace(/\s+/g, " ").trim(), HEADER_MAX)),
      headerUnsure: headerRow === undefined && nameless * 2 > headerCells.length,
      top: shownRows.slice(0, TOP_ROWS).map((r) => ({ row: r.row, cells: r.cells.slice(0, TOP_COLUMNS).map((c) => short(c.replace(/\s+/g, " ").trim(), TOP_CELL_MAX)) })),
    },
  };
}

// The "rows to fix" download puts an apostrophe before a cell a spreadsheet would run as a formula
// (components/importer/result.tsx): it comes off again when the fixed file is imported.
const unescaped = (cell: string) => (/^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell);
const cleanCell = (cell: string) => unescaped(cell.slice(0, CELL_MAX));

// Header words that suggest each field, checked in this order so "Contact Email" becomes the
// contact's email rather than their name, and "Company Name" the company rather than a contact.
const GUESSES: [ImportField, RegExp][] = [
  ["contactEmail", /\be ?mail\b/],
  ["website", /\b(website|web site|web|www|homepage|home page|url|domain|site|link)\b/],
  ["contactName", /\b(contact|recruiter|poc|point of contact|person|rep)\b/],
  ["industry", /\b(industry|sector|category|field|vertical|segment|what they do)\b|^(company |business |org |sponsor )?(type|kind)( of (company|business|org|organization|sponsor))?$/],
  ["notes", /\b(notes?|comments?|status|history|details|remarks)\b/],
  ["name", /\b(company|organization|organisation|org|sponsor|business|employer|name)\b/],
];

// Whether the name column was found from its header, or only assumed (no header looked like one).
function nameHeaderFound(headers: string[], mapping: ImportMapping): boolean {
  const pattern = GUESSES.find(([field]) => field === "name")?.[1];
  const header = headers[mapping.name]?.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() ?? "";
  return Boolean(pattern?.test(header));
}

// An email address alone in a cell.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// No address is longer than 254 characters, so a longer cell never reaches the pattern.
const EMAIL_CELL = { test: (cell: string) => cell.length <= 254 && EMAIL_PATTERN.test(cell) };
const SAMPLE_ROWS = 25;

// The column whose filled cells are mostly email addresses (the first such column), or null. Used
// when no header says "email": a tracker's "Contact info" column usually holds addresses, and
// without this they became contact names ("info@acme.com"), so drafts greeted "Hi info,".
function emailColumn(headerCount: number, rows: { cells: string[] }[]): number | null {
  const sample = rows.slice(0, SAMPLE_ROWS);
  for (let c = 0; c < headerCount; c++) {
    const cells = sample.map((r) => (r.cells[c] ?? "").trim()).filter(Boolean);
    // Half the filled cells holding an address is enough: trackers mix in portal links and
    // cells with two addresses (splitEmailCell takes the first).
    const withEmail = cells.filter((cell) => EMAIL_CELL.test(cell) || emailsIn(cell).length > 0).length;
    if (cells.length > 0 && withEmail / cells.length >= 0.5) return c;
  }
  return null;
}

// A cell that is only a web address, with or without http ("acme.com", "www.acme.com/about").
const SITE_CELL = /^(?:https?:\/\/)?(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}(?:[/?#]\S*)?$/i;
// The column whose filled cells are mostly web addresses, or null. Used when no header says "website".
function siteColumn(headerCount: number, rows: { cells: string[] }[], used: ReadonlySet<number>): number | null {
  const sample = rows.slice(0, SAMPLE_ROWS);
  for (let c = 0; c < headerCount; c++) {
    if (used.has(c)) continue;
    const cells = sample.map((r) => (r.cells[c] ?? "").trim()).filter(Boolean);
    const sites = cells.filter((cell) => cell.length <= COMPANY_LIMITS.website && SITE_CELL.test(cell)).length;
    if (cells.length > 0 && sites / cells.length > 0.5) return c;
  }
  return null;
}

// The sheet's own row numbers ("#", "No.", "ID" over 1, 2, 3): worth nothing in a company's notes.
const COUNT_HEADER = /^(#|no\.?|nr\.?|num(ber)?|id|row|s\/?n|index)$/i;
function rowNumberColumn(header: string, rows: { cells: string[] }[], column: number): boolean {
  const filled = rows.map((r) => (r.cells[column] ?? "").trim()).filter(Boolean);
  const numbers = filled.filter((v) => /^\d{1,6}\.?$/.test(v)).map((v) => parseInt(v, 10));
  // A repeated header row puts one word among the numbers.
  if (numbers.length === 0 || numbers.length < filled.length * 0.8) return false;
  if (COUNT_HEADER.test(header.trim())) return true;
  return numbers.length > 2 && numbers.every((n, i) => n === numbers[0] + i) && numbers[0] <= 1;
}

// A first guess at which column fills which field, from the headers. Each column is used once;
// if no header looks like a company name, the first column is assumed to be it. With the file's
// rows, a column of email addresses becomes the contact's email when no header named one.
export function guessMapping(headers: string[], rows: { cells: string[] }[] = []): ImportMapping {
  const mapping: ImportMapping = { name: -1, industry: null, website: null, notes: null, contactName: null, contactEmail: null };
  const used = new Set<number>();
  const normalized = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
  // With the file's rows, a Status column is read as stages when code recognises at least one of
  // its values. Each guess is shown for the person to change before anything is imported.
  const stage = rows.length > 0 ? stageColumn(normalized, rows) : null;
  if (stage) {
    mapping.stage = stage.column;
    mapping.stageValues = stage.values;
    used.add(stage.column);
  }
  for (const [field, pattern] of GUESSES) {
    const index = normalized.findIndex((h, i) => !used.has(i) && pattern.test(h));
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  if (mapping.contactEmail === null) {
    const c = emailColumn(headers.length, rows);
    if (c !== null) {
      // Whatever field the header gave this column (usually the contact's name) lets it go.
      for (const field of IMPORT_FIELDS) if (field !== "name" && mapping[field] === c) mapping[field] = null;
      if (mapping.name !== c) {
        mapping.contactEmail = c;
        used.add(c);
      }
    }
  }
  if (mapping.website === null) {
    const c = siteColumn(headers.length, rows, used);
    if (c !== null) {
      mapping.website = c;
      used.add(c);
    }
  }
  if (mapping.name === -1) {
    const free = [...headers.keys()].find((i) => !used.has(i));
    if (free !== undefined) {
      mapping.name = free;
    } else {
      // Every column was guessed as something else (a one-column file headed "Email", say):
      // the first column becomes the name, and whatever field had it is cleared.
      for (const field of IMPORT_FIELDS) if (field !== "name" && mapping[field] === 0) mapping[field] = null;
      if (mapping.stage === 0) mapping.stage = null;
      mapping.name = 0;
    }
  }
  // With the file's rows, every other column that has something in it is kept in the notes as
  // "Header: value" lines, so a tracker's Liaison, Type of request and Comments aren't dropped.
  if (rows.length > 0) {
    const taken = new Set([...IMPORT_FIELDS.map((f) => mapping[f]), mapping.stage ?? null].filter((c) => c !== null));
    // A yes/no column ("Reached Out: TRUE") says little once stages are read, so it starts unticked.
    const more = headers.map((_, i) => i).filter((i) => !taken.has(i) && rows.some((r) => (r.cells[i] ?? "").trim() !== "") && !yesNoColumn(rows, i) && !rowNumberColumn(headers[i], rows, i));
    if (more.length > 0) mapping.moreNotes = more;
  }
  return mapping;
}

// A column whose filled cells are all yes/no words (TRUE, FALSE, yes, no, x).
const YES_NO = /^(true|false|yes|no|y|n|x)$/i;
function yesNoColumn(rows: { cells: string[] }[], column: number): boolean {
  const filled = rows.map((r) => (r.cells[column] ?? "").trim()).filter(Boolean);
  return filled.length > 0 && filled.every((v) => YES_NO.test(v));
}

// A spreadsheet's TRUE and FALSE read as Yes and No in the notes.
const readable = (value: string) => (/^true$/i.test(value) ? "Yes" : /^false$/i.test(value) ? "No" : value);

const UNKNOWN_STATUS_MAX = 12;
// The first column headed like a status whose values code can read as stages (lib/import-stage.ts).
function stageColumn(normalized: string[], rows: { cells: string[] }[]): { column: number; values: Record<string, Stage> } | null {
  const read = (column: number, share: number) => {
    const values = statusValues(column, rows);
    if (!values) return null;
    const guessed = values.flatMap((v) => (v.guess ? [[v.key, v.guess] as const] : []));
    // A column headed Status whose few values say nothing code knows is still read as one: the person
    // says what each means, rather than every company quietly starting at Not contacted.
    const unknownStatus = share === 0 && values.length > 0 && values.length <= UNKNOWN_STATUS_MAX;
    return unknownStatus || (guessed.length > 0 && guessed.length >= values.length * share) ? { column, values: Object.fromEntries(guessed) } : null;
  };
  // A header that says status outright first. A looser one ("Where we're at", "Update", "State")
  // only when most of its values read as a status, so a column of US states never does.
  for (const [header, share] of [[STATUS_HEADER, 0], [LOOSE_STATUS_HEADER, 0.6]] as const) {
    for (const [column, name] of normalized.entries()) {
      const found = header.test(name) ? read(column, share) : null;
      if (found) return found;
    }
  }
  return null;
}

// A status column chosen with no meanings yet (picked by hand, or sent by an agent) gets code's
// guesses, the same ones a column found from its header gets, for the person to change.
function withStageValues(rows: { cells: string[] }[], mapping: ImportMapping): ImportMapping {
  if (mapping.stage === null || mapping.stage === undefined || mapping.stageValues) return mapping;
  const values = statusValues(mapping.stage, rows) ?? [];
  return { ...mapping, stageValues: Object.fromEntries(values.flatMap((v) => (v.guess ? [[v.key, v.guess] as const] : []))) };
}

export type CheckedRow = {
  row: number;
  company: CompanyFields;
  // The stage the row's status value maps to, when a stage column is chosen and the value is mapped.
  stage?: Stage;
  // The status cell, when a stage column is chosen and nobody has said what its value means: the row
  // can't be imported until someone does (runImport).
  unread?: string;
  // What the row says about not contacting the company, as "Header: cell" lines. It comes in as
  // Declined (mapping.keepDoNotContact turns that off).
  doNotContact?: string;
  contact: ContactFields | null;
  errors: string[];
  // Never block the row: what was left out of it, and why ("contact left out: no valid email").
  warnings: string[];
};

// A cell that held bytes the file's encoding couldn't map (U+FFFD): never saved.
const UNREADABLE = "\uFFFD";
const UNREADABLE_ROW = "This row has characters Coppice can't read. In Excel use Save As, CSV UTF-8.";

const namedFromEmailWarning = (name: string) => (name.includes("@") ? `Contact has no name yet, only the email ${name}.` : `Contact named “${name}” from their email.`);
// Whether a row's contact is only a stand-in made from its email (no name cell), so a real name
// found elsewhere (Smart import's reading of the notes) may take its place.
export const namedFromEmail = (row: Pick<CheckedRow, "contact" | "warnings">) =>
  Boolean(row.contact?.email) && row.warnings.includes(namedFromEmailWarning(row.contact?.name ?? ""));

// The contact a row brings, if any, and what was left out. A company is never refused over its
// contact: with an email and no name, the name is read from the address (lib/placeholders.ts
// nameFromEmail: "Tanya Stuart" for tanya.stuart@, the address itself for hello@orbit.com, so no
// name is guessed); a bad email is left out (with the name kept, when there is one).
function checkContact(nameCell: string, emailCell: string): { contact: ContactFields | null; warnings: string[]; emailDropped: boolean } {
  const name = nameCell.trim();
  const email = emailCell.trim();
  if (!name && !email) return { contact: null, warnings: [], emailDropped: false };
  const warnings: string[] = [];
  const parsedEmail = email ? contactFieldsSchema.shape.email.safeParse(email) : null;
  const goodEmail = parsedEmail?.success ? parsedEmail.data : null;
  const emailDropped = email !== "" && !goodEmail;
  if (emailDropped) warnings.push(name ? "Contact email left out: not a valid address. It's kept in the notes." : "Contact left out: no valid email. What the cell says is kept in the notes.");
  let contactName = name;
  if (!contactName && goodEmail) {
    contactName = nameFromEmail(goodEmail);
    warnings.push(namedFromEmailWarning(contactName));
  }
  if (!contactName) return { contact: null, warnings, emailDropped };
  const parsed = contactFieldsSchema.safeParse({ name: contactName, email: goodEmail, title: null });
  if (!parsed.success) return { contact: null, warnings: [...warnings, `Contact left out: ${parsed.error.issues[0].message} It's kept in the notes.`], emailDropped: email !== "" };
  return { contact: parsed.data, warnings, emailDropped };
}

// A header short enough to lead a notes line: "Contact info and/or application portal (if any)"
// reads "Contact info". Brackets go, then the first of a pair ("x and/or y", "x / y", "x - y"),
// then whole words up to about 36 characters. A header that's already short is kept as written.
export function noteLabel(header: string): string {
  const whole = header.replace(/\s+/g, " ").trim();
  if (whole.length <= 24) return whole;
  const plain = whole.replace(/\s*[([][^)\]]*[)\]]\s*/g, " ").replace(/\s+/g, " ").trim() || whole;
  if (plain.length <= 24) return plain;
  const first = plain.split(/\s+(?:and\/or|and|or)\s+|\s*\/\s*|\s+[-\u2013]\s+|[:;,]\s*/i)[0].trim() || plain;
  if (first.length <= 36) return first;
  const words = first.split(" ");
  let out = words[0];
  for (const w of words.slice(1)) {
    if (`${out} ${w}`.length > 36) break;
    out = `${out} ${w}`;
  }
  // Cut short, it shouldn't end on a little word ("Notes from the first meeting with").
  return out.replace(/(?:\s+(?:a|an|the|of|to|and|or|for|from|with|about|in|on|at|by))+$/i, "") || out;
}

// The extra notes lines of a row: each extra notes column, then the status cell when stages are
// read from it (so "Ghosted" isn't lost when it maps to Contacted), as "Header: value", the header
// shortened by noteLabel and TRUE/FALSE read as Yes/No.
function extraLines(headers: string[], mapping: ImportMapping, at: (c: number) => string): string[] {
  const columns = [...(mapping.moreNotes ?? []), ...(mapping.stage === null || mapping.stage === undefined ? [] : [mapping.stage])];
  return columns.flatMap((c) => {
    const value = at(c).trim();
    return value ? [`${headers[c]?.trim() ? noteLabel(headers[c]) : `Column ${c + 1}`}: ${readable(value)}`] : [];
  });
}

// Every email address in a cell, wherever it sits ("a@x.com & b@x.com", "apply at x.com/jobs or a@x.com").
// The pattern only splits at the "@", so it never goes back over a cell: one pattern for the whole
// address took a tenth of a second on a long cell built to fool it, and a sheet holds 150 of those.
const AROUND_AT = /([^\s@,;:<>()&"'/]{1,64})@(?=([^\s@,;:<>()&"'/]{1,254}))/g;
function emailsIn(text: string): string[] {
  // Nothing before the "@" to match costs the most, so a cell with none is never searched.
  if (!text.includes("@")) return [];
  return [...text.matchAll(AROUND_AT)].flatMap(([, local, domain]) => {
    let end = domain.length;
    while (end > 0 && !/[a-z0-9]/i.test(domain[end - 1])) end--;
    const host = domain.slice(0, end);
    const dot = host.lastIndexOf(".");
    return dot > 0 && host.length - dot <= 64 ? [`${local}@${host}`] : [];
  });
}
export function splitEmailCell(cell: string): { email: string; rest: string | null } {
  const text = cell.trim();
  const [first, ...others] = emailsIn(text);
  // No address at all, only an application portal link: kept in the notes, no contact.
  // A link only goes to the notes; any other text is checked as an email as before (and reported).
  if (first === undefined) return /^(https?:\/\/|www\.)\S+$/i.test(text) ? { email: "", rest: text } : { email: text, rest: null };
  if (others.length === 0 && first === text) return { email: text, rest: null };
  return { email: first, rest: text };
}

const NOTES_CUT = `Some columns were left out of the notes: together they'd go over ${COMPANY_LIMITS.notes.toLocaleString("en-US")} characters.`;
// The Notes cell, then the extra lines, keeping whole lines while they fit the notes limit.
function combinedNotes(notesCell: string, lines: string[]): { notes: string; cut: boolean } {
  let notes = notesCell.trim();
  let cut = false;
  for (const line of lines) {
    const next = notes ? `${notes}\n${line}` : line;
    if (next.length > COMPANY_LIMITS.notes) {
      cut = true;
      continue;
    }
    notes = next;
  }
  return { notes, cut };
}

// What people type to say a cell is empty: read as empty, not as a bad website or email.
const FILLER = /^\s*(n\/?a|none|tbd|null|[-\u2013\u2014]+)\s*$/i;

// How much of a do-not-contact cell is repeated on the row it is carried to.
const DNC_CELL_MAX = 200;

// Checks every row with the same rules as the Add company form. The contact is checked like the
// Add contact form, but only ever leaves the row with a warning. A website that isn't an address
// ("ask Sam") doesn't refuse the company either: it goes to the notes, and the warning says so.
export function checkRows(table: Table, mapping: ImportMapping): ActionResult<CheckedRow[]> {
  const columns = [...IMPORT_FIELDS.map((f) => mapping[f]), ...(mapping.moreNotes ?? []), mapping.stage ?? null];
  const outOfRange = columns.some((c) => c !== null && c >= table.headers.length);
  if (outOfRange) return { ok: false, error: "The column choices don't match this file. Choose them again." };

  return {
    ok: true,
    data: table.rows.map(({ row, cells }) => {
      const cell = (field: ImportField) => {
        const index = mapping[field];
        const value = index === null ? "" : (cells[index] ?? "");
        return FILLER.test(value) && field !== "name" && field !== "notes" ? "" : value;
      };
      const errors: string[] = [];

      const at = (c: number) => cells[c] ?? "";
      // A contact cell holding two emails, a portal link and an email, or only a link: the first email
      // (if any) is the contact's, and the whole cell is kept in the notes.
      const emailCell = splitEmailCell(cell("contactEmail"));
      const emailLine = emailCell.rest && mapping.contactEmail !== null ? [`${table.headers[mapping.contactEmail] ?? "Email"}: ${emailCell.rest}`] : [];
      const checkedContact = checkContact(cell("contactName"), emailCell.email);
      // Whatever a cell says that its field can't hold goes to the notes, so nothing typed is lost.
      const line = (field: ImportField) => [`${noteLabel(table.headers[mapping[field] ?? -1] ?? field)}: ${cell(field).trim()}`];
      const website = companyFieldsSchema.shape.website.safeParse(cell("website")).success;
      const leftOver = [
        ...(website ? [] : line("website")),
        ...(checkedContact.emailDropped && !emailCell.rest ? line("contactEmail") : []),
        ...(cell("contactName").trim() && !checkedContact.contact ? line("contactName") : []),
      ];
      const { notes, cut } = combinedNotes(cell("notes"), [...leftOver, ...extraLines(table.headers, mapping, at), ...emailLine]);
      const companyInput = { name: cell("name"), industry: cell("industry"), website: website ? cell("website") : "", notes };
      const unreadable = [...Object.values(companyInput), cell("website"), cell("contactName"), cell("contactEmail")].some((v) => v.includes(UNREADABLE));
      const company = companyFieldsSchema.safeParse(companyInput);
      if (unreadable) errors.push(UNREADABLE_ROW);
      else if (!company.success) errors.push(...company.error.issues.map((i) => i.message));

      const contact = errors.length ? null : checkedContact.contact;
      const typoOf = contact?.email && company.success ? emailDomainTypo(contact.email, company.data.website) : null;
      const warnings = [
        ...(website || errors.length ? [] : ["Website left out: not a web address. It's kept in the notes."]),
        ...(errors.length ? [] : checkedContact.warnings),
        ...(cut && errors.length === 0 ? [NOTES_CUT] : []),
        ...(typoOf ? [`Contact email's domain is close to the website, ${typoOf}, but not the same. Check it isn't a typo.`] : []),
      ];
      const stageCell = mapping.stage === null || mapping.stage === undefined ? "" : at(mapping.stage);
      const value = statusKey(stageCell);
      const mapped = value ? mapping.stageValues?.[value] : undefined;
      // Do-not-contact lines are looked for in every cell but the name and the email. The status
      // cell's own meaning is the person's to change, so it alone never overrides their choice.
      const warned = cells.flatMap((c, i) => (i !== mapping.name && i !== mapping.contactEmail && findDoNotContact(c) ? [i] : []));
      const dncStage = warned.some((i) => i !== mapping.stage) && !mapping.keepDoNotContact;
      const stage: Stage | undefined = dncStage ? "DECLINED" : mapped;
      const doNotContact = warned.map((i) => `${noteLabel(table.headers[i] ?? "") || `Column ${i + 1}`}: ${short(cells[i].replace(/\s+/g, " ").trim(), DNC_CELL_MAX)}`).join(". ");

      // Rows with errors show what was typed (trimmed); good rows show the checked values.
      const typed = (value: string) => value.trim() || null;
      const shown =
        company.success && !unreadable
          ? company.data
          : { name: companyInput.name.trim(), industry: typed(companyInput.industry), website: typed(cell("website")), notes: typed(cell("notes")) };
      return { row, company: shown, contact, errors, warnings, ...(stage && { stage }), ...(value && !stage && { unread: short(stageCell.trim(), 80) }), ...(doNotContact && { doNotContact }) };
    }),
  };
}

// A row that imports as a company but looks like a broken line: more fields than the header has
// (a stray comma, or a line exported with semicolons, like "Broken Row Co;brokenrow.com;;;;,,,"),
// or a name holding a semicolon or a tab (the whole line landed in one cell). It isn't refused, as
// a company name may hold anything; it is suggested as a skip with the reason, for a person to
// decide. Null when the row looks fine.
export function malformedReason(cells: string[], headerCount: number, name: string): string | null {
  if (name.includes("\t")) return "The name has a tab in it, so this line was probably split with tabs instead of commas.";
  if (name.includes(";")) return "The name has a semicolon in it, so this line was probably split with semicolons instead of commas.";
  if (cells.length > headerCount) {
    return `This line has ${cells.length} fields but the header has ${headerCount}, so its cells may have shifted into the wrong columns.`;
  }
  return null;
}

// Names a sheet gives its sums. "Total Energies" and "Total Wine" are companies, so only a whole
// name, or "total" with a word for what was added up, counts.
const SUM_ROW = /^(grand |sub ?|running |overall )?totals?( (raised|amount|ask|asked|sponsors?|companies|committed|pledged|received|paid|sponsorship|funds|funding|so far))?$|^(sum|average|avg|count)$/;
const plainWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// A row that is not a company: a sum, the column names again further down, or the club itself.
// Suggested as a skip with the reason, for a person to decide.
export function notCompanyReason(cells: string[], headers: string[], name: string, workspaceName: string): string | null {
  const plain = plainWords(name);
  if (SUM_ROW.test(plain)) return "This looks like a total at the foot of the sheet, so it may not be a company.";
  const same = cells.filter((c, i) => c.trim() !== "" && plainWords(c) === plainWords(headers[i] ?? "")).length;
  if (same >= 2) return "This row repeats the column names, so it may not be a company.";
  if (plain !== "" && plain === plainWords(workspaceName)) return "This is your own workspace's name, so it may not be a sponsor.";
  return null;
}

// Every row that checks out but looks malformed or isn't a company, with its reason (rows with
// errors are reported as errors instead).
export function malformedRows(table: Table, checked: CheckedRow[], workspaceName = ""): { row: number; name: string; reason: string }[] {
  const cellsOf = new Map(table.rows.map((r) => [r.row, r.cells]));
  return checked.flatMap((r) => {
    if (r.errors.length > 0) return [];
    const cells = cellsOf.get(r.row) ?? [];
    const reason = malformedReason(cells, table.headers.length, r.company.name) ?? notCompanyReason(cells, table.headers, r.company.name, workspaceName);
    return reason ? [{ row: r.row, name: r.company.name, reason }] : [];
  });
}

export type ExistingMatch = { id: string; name: string; website: string | null; archived: boolean };
// Rows (and existing companies) that look alike: same name ignoring case and legal suffixes, or
// same website domain. Linked transitively: if row 3 matches row 5 by name and row 5 matches an
// existing company by website, all three are one group.
type DuplicateGroup = { rows: number[]; existing: ExistingMatch[]; matchedOn: MatchReason[] };

async function findGroups(tx: Tx, workspaceId: string, rows: CheckedRow[]): Promise<DuplicateGroup[]> {
  const keyed = rows.map((r) => ({ row: r.row, nameKey: nameKey(r.company.name), domainKey: domainKey(r.company.website) }));
  if (keyed.length === 0) return [];
  const names = [...new Set(keyed.map((k) => k.nameKey))];
  const domains = [...new Set(keyed.flatMap((k) => (k.domainKey ? [k.domainKey] : [])))];
  const existing = await tx.company.findMany({
    where: { workspaceId, OR: [{ nameKey: { in: names } }, ...(domains.length ? [{ domainKey: { in: domains } }] : [])] },
    select: { id: true, name: true, website: true, archivedAt: true, nameKey: true, domainKey: true },
    orderBy: { createdAt: "asc" },
  });

  const items = [
    ...existing.map((c) => ({ ...c, row: null })),
    ...keyed.map((k) => ({ ...k, id: `row:${k.row}`, name: "", website: null, archivedAt: null })),
  ];
  // A group matters if it has a row from the file and something else: another row or a company.
  // Its reasons are only the ones a row shares: two saved companies that share a website don't
  // make a row's group "same website".
  const viaRow = (members: typeof items, reason: MatchReason) => {
    const keyOf = (m: (typeof items)[number]) => (reason === "name" ? m.nameKey : m.domainKey);
    const count = new Map<string, number>();
    for (const m of members) {
      const key = keyOf(m);
      if (key) count.set(key, (count.get(key) ?? 0) + 1);
    }
    return members.some((m) => m.row !== null && (count.get(keyOf(m) ?? "") ?? 0) > 1);
  };
  return groupLookAlikes(items)
    .map((g) => ({
      rows: g.members.flatMap((m) => (m.row === null ? [] : [m.row])).sort((a, b) => a - b),
      existing: g.members.flatMap((m) => (m.row === null ? [{ id: m.id, name: m.name, website: m.website, archived: m.archivedAt !== null }] : [])),
      matchedOn: g.matchedOn.filter((reason) => viaRow(g.members, reason)),
    }))
    .filter((g) => g.rows.length > 0)
    .sort((a, b) => a.rows[0] - b.rows[0]);
}

// What the person sees before importing: suggested defaults are to skip rows that match a
// company already in the workspace, and inside the file to import the first of each look-alike
// group and skip the rest.
function defaultSkips(groups: DuplicateGroup[]): number[] {
  return groups.flatMap((g) => (g.existing.length > 0 ? g.rows : g.rows.slice(1))).sort((a, b) => a - b);
}

export type ImportPreview = {
  headers: string[];
  mapping: ImportMapping;
  rowCount: number;
  // The first 10 rows as they'll be imported, with their problems.
  sample: CheckedRow[];
  // Every row that can't be imported, and why (with the name as typed, for the result's list).
  errors: { row: number; name: string; messages: string[] }[];
  // Rows that import with something left out (a contact without a valid email). Never blocking.
  warnings: { row: number; name: string; messages: string[] }[];
  // Rows that look like a broken line or aren't a company (malformedReason, notCompanyReason): suggested as skips, for a person to decide.
  malformed: { row: number; name: string; reason: string }[];
  // Whether the name column was only assumed (no header looked like a company name).
  nameAssumed: boolean;
  // Where the column names were read from, and what was above them (lib/csv-header.ts). `top` is the
  // sheet's first rows, to choose another one from.
  headerRow: number;
  headerUnsure: boolean;
  above: string[];
  top: Table["top"];
  // Set when the file wasn't UTF-8 and was read as Windows (Western) text instead.
  encodingGuess?: "windows-1252";
  groups: DuplicateGroup[];
  // Names inside other names, shown with the groups above; they suggest no skips.
  contained: NameLookalike[];
  // Name and website of every row that's in a group, so the choices can say which row is which.
  labels: { row: number; name: string; website: string | null }[];
  // What else each of those rows (and the ones in `contained`) says, to choose between them.
  details: RowDetail[];
  // Rows that say not to contact the company, with the words, in the notes or a cell nobody reads.
  doNotContact: { row: number; name: string; says: string }[];
  defaultSkips: number[];
  // Existing companies shown as possible duplicates; sent back with the import, so a company
  // added in between is noticed instead of slipping through.
  seen: string[];
  // The name of every row that can be imported, so the result can say which went in.
  names: { row: number; name: string }[];
  // The stage column's values with how many rows have each and what it maps to (null: nobody has said
  // yet, and its rows can't be imported until someone does), and how many importable rows land in each
  // stage. Empty with no stage column. `rows`: the importable rows that have it. `aside`: only found in
  // rows that may not be companies (a repeated header, a total), which start skipped.
  statuses: { key: string; label: string; count: number; stage: Stage | null; rows: number[]; aside: boolean }[];
  stageCounts: Partial<Record<Stage, number>>;
  // Rows whose own status cell says Committed or Declined: Smart import doesn't hold those back.
  settled: number[];
  // The importable rows with a stage and what it is, to count the ones still coming in once some are
  // skipped (lib/import-review.ts stagesComingIn). stageCounts counts all of them.
  rowStages: { row: number; stage: Stage }[];
  // The columns nothing reads: not imported (also returned by the MCP preview).
  notImported: string[];
};

export type RowDetail = { row: number; status: string | null; contact: string | null; notes: string | null; doNotContact: boolean };
const DETAIL_MAX = 80;
function rowDetail(table: Table, mapping: ImportMapping, r: CheckedRow): RowDetail {
  const cells = table.rows.find((t) => t.row === r.row)?.cells ?? [];
  const cell = (c: number | null | undefined) => (c === null || c === undefined ? null : short((cells[c] ?? "").replace(/\s+/g, " ").trim(), DETAIL_MAX) || null);
  const contact = r.contact ? [r.contact.name, r.contact.email].filter((v, i, all) => v && all.indexOf(v) === i).join(", ") : null;
  return { row: r.row, status: cell(mapping.stage), contact, notes: cell(mapping.notes), doNotContact: Boolean(r.doNotContact) };
}

const PREVIEW_ROWS = 10;

export async function previewImport(
  tenant: Tenant,
  text: string,
  mapping: ImportMapping | null,
  encodingGuess?: "windows-1252",
  // The row the person said holds the column names: the columns are then guessed again from it.
  headerRow?: number,
): Promise<ActionResult<ImportPreview>> {
  const pickedRow = mapping ? mapping.headerRow : headerRow;
  const table = parseCsv(text, pickedRow);
  if (!table.ok) return table;
  const chosen: ImportMapping = mapping
    ? withStageValues(table.data.rows, mapping)
    : { ...guessMapping(table.data.headers, table.data.rows), ...(pickedRow === undefined ? {} : { headerRow: pickedRow }) };
  const checked = checkRows(table.data, chosen);
  if (!checked.ok) return checked;

  const valid = checked.data.filter((r) => r.errors.length === 0);
  const { groups, saved, workspaceName } = await withTenant(tenant, async (tx) => ({
    workspaceName: (await tx.workspace.findUnique({ where: { id: tenant.workspaceId }, select: { name: true } }))?.name ?? "",
    groups: await findGroups(tx, tenant.workspaceId, valid),
    saved: valid.length > 0 ? await loadSavedNames(tx, tenant.workspaceId) : [],
  }));
  // Compared after the transaction has closed: it is plain code over every saved name.
  const contained = findContained(valid, saved);
  const grouped = new Set(groups.flatMap((g) => g.rows));
  const malformed = malformedRows(table.data, checked.data, workspaceName);
  const compared = new Set([...grouped, ...contained.flatMap((g) => g.rows.map((r) => r.row))]);
  return {
    ok: true,
    data: {
      headers: table.data.headers,
      mapping: chosen,
      rowCount: checked.data.length,
      sample: checked.data.slice(0, PREVIEW_ROWS),
      errors: checked.data.filter((r) => r.errors.length > 0).map((r) => ({ row: r.row, name: r.company.name, messages: r.errors })),
      warnings: valid.filter((r) => r.warnings.length > 0).map((r) => ({ row: r.row, name: r.company.name, messages: r.warnings })),
      nameAssumed: mapping === null && !nameHeaderFound(table.data.headers, chosen),
      headerRow: table.data.headerRow,
      headerUnsure: table.data.headerUnsure,
      above: table.data.above,
      top: table.data.top,
      ...(encodingGuess ? { encodingGuess } : {}),
      groups,
      contained,
      labels: valid.filter((r) => grouped.has(r.row)).map((r) => ({ row: r.row, name: r.company.name, website: r.company.website ?? null })),
      details: valid.filter((r) => compared.has(r.row)).map((r) => rowDetail(table.data, chosen, r)),
      doNotContact: valid.flatMap((r) => (r.doNotContact ? [{ row: r.row, name: r.company.name, says: r.doNotContact }] : [])),
      malformed,
      defaultSkips: [...new Set([...defaultSkips(groups), ...malformed.map((m) => m.row)])].sort((a, b) => a - b),
      seen: groups.flatMap((g) => g.existing.map((c) => c.id)),
      names: valid.map((r) => ({ row: r.row, name: r.company.name })),
      statuses: statusSummary(table.data, chosen, valid, malformed),
      stageCounts: valid.reduce<Partial<Record<Stage, number>>>((counts, r) => {
        if (r.stage) counts[r.stage] = (counts[r.stage] ?? 0) + 1;
        return counts;
      }, {}),
      settled: valid.filter((r) => r.stage === "COMMITTED" || r.stage === "DECLINED").map((r) => r.row),
      rowStages: valid.flatMap((r) => (r.stage ? [{ row: r.row, stage: r.stage }] : [])),
      notImported: unusedColumns(table.data.headers, chosen),
    },
  };
}

function statusSummary(table: Table, mapping: ImportMapping, valid: CheckedRow[], malformed: ImportPreview["malformed"]): ImportPreview["statuses"] {
  const column = mapping.stage;
  if (column === null || column === undefined) return [];
  const importable = new Set(valid.map((r) => r.row));
  const aside = new Set(malformed.map((m) => m.row));
  const rows = table.rows.filter((r) => importable.has(r.row));
  const has = new Map<string, number[]>();
  for (const r of rows) {
    const key = statusKey(r.cells[column] ?? "");
    has.set(key, [...(has.get(key) ?? []), r.row]);
  }
  const counted = (v: StatusValue) => {
    const all = has.get(v.key) ?? [];
    const companies = all.filter((row) => !aside.has(row)).length;
    return { key: v.key, label: v.label, count: companies || all.length, stage: mapping.stageValues?.[v.key] ?? null, rows: all, aside: companies === 0 };
  };
  return (statusValues(column, rows) ?? []).map(counted);
}

// The headers of the columns no field, extra notes or stage reads.
export function unusedColumns(headers: string[], mapping: ImportMapping): string[] {
  const used = new Set([...IMPORT_FIELDS.map((f) => mapping[f]), ...(mapping.moreNotes ?? []), mapping.stage ?? null].filter((c) => c !== null));
  return headers.flatMap((h, i) => (used.has(i) ? [] : [h]));
}

// Whether the rows bring Committed or Declined companies the person hasn't confirmed.
const CLOSED_UNCONFIRMED = "Some rows would import as Committed or Declined. Tick that those are right, then import.";
export const closedUnconfirmed = (rows: CheckedRow[], mapping: ImportMapping) =>
  !mapping.closedConfirmed && rows.some((r) => r.stage === "COMMITTED" || r.stage === "DECLINED");

// A status value nobody has said the meaning of never goes in as Not contacted by itself.
function unreadStatuses(rows: CheckedRow[]): string | null {
  const values = [...new Map(rows.flatMap((r) => (r.unread ? [[statusKey(r.unread), r.unread] as const] : []))).values()];
  if (values.length === 0) return null;
  if (values.length > STATUS_VALUES_MAX) return `The status column has more than ${STATUS_VALUES_MAX} different values, so it can't be read as stages. Choose another column for the status, or none.`;
  const shown = values.slice(0, 5).map((v) => `\u201c${v}\u201d`).join(", ");
  return `Choose a stage for every status first. Coppice couldn't read ${shown}${values.length > 5 ? ` and ${values.length - 5} more` : ""}.`;
}

const reviewSources = (rows: CheckedRow[], groups: DuplicateGroup[], contained: NameLookalike[]) =>
  previewSources({ groups, contained, labels: rows.map((r) => ({ row: r.row, name: r.company.name, website: r.company.website ?? null })) });

// A do-not-contact row skipped as a duplicate is never lost with it: what it says goes into the notes
// of the rows kept from its group, and one of those that would still be open to claim is Declined.
function carryDoNotContact(rows: CheckedRow[], groups: { rows: { row: number }[] }[], skipped: ReadonlySet<number>): CheckedRow[] {
  const byRow = new Map(rows.map((r) => [r.row, r]));
  const carried = new Map<number, { lines: string[]; decline: boolean }>();
  for (const g of groups) {
    const left = g.rows.flatMap(({ row }) => (skipped.has(row) && byRow.get(row)?.doNotContact ? [byRow.get(row) as CheckedRow] : []));
    if (left.length === 0) continue;
    const lines = left.map((r) => `Row ${r.row} of the sheet, skipped as a duplicate, says: ${r.doNotContact}`);
    for (const { row } of g.rows) if (!skipped.has(row)) carried.set(row, { lines, decline: declinesTheKept(left) });
  }
  return rows.flatMap((r) => {
    if (skipped.has(r.row)) return [];
    const extra = carried.get(r.row);
    if (!extra) return [r];
    const added = extra.lines.join("\n");
    const notes = [(r.company.notes ?? "").slice(0, Math.max(0, COMPANY_LIMITS.notes - added.length - 1)), added].filter(Boolean).join("\n").slice(0, COMPANY_LIMITS.notes);
    const stage = carriedStage(r.stage, extra.decline);
    return [{ ...r, company: { ...r.company, notes }, ...(stage && { stage }) }];
  });
}

// `stages` counts the companies written, by the stage each one landed in (a mapped status, else
// Smart import's reading, else Not contacted), so the result screen describes exactly what went in.
export type ImportResult = { imported: number; skipped: number; errored: number; stages: Partial<Record<Stage, number>> };

// Smart import (lib/smart-import/) passes a hook that, inside the import's transaction, checks
// what the person accepted from the AI's reading and returns it per row: a stage, dates, a line
// added to the notes, and a contact for a row that has none. It also returns the look-alike groups
// it flagged (rows and existing company ids), recorded like the exact ones below when imported.
// Without a hook nothing changes.
export type RowExtras = { stage?: Stage; lastContactedAt?: Date; nextFollowUpAt?: Date; noteLine?: string; contact?: ContactFields };
export type SmartExtras = { rows: Map<number, RowExtras>; lookalikes: { rows: number[]; existing: string[] }[] };
export type SmartHook = (tx: Tx, rows: CheckedRow[]) => Promise<ActionResult<SmartExtras>>;

const withNoteLine = (notes: string | null, line: string | undefined) => (line ? (notes ? `${notes}\n\n${line}` : line) : notes);

// Imports the file in one transaction: either every chosen row goes in, or none do.
// `skip` is the rows the person chose to skip; `seen` is the existing look-alikes their preview
// showed. Importing a row that matched an existing company (or another imported row) records the
// pair as "separate entries", like Add company does, so it isn't flagged again.
export async function runImport(
  tenant: Tenant,
  text: string,
  sent: ImportMapping,
  skip: number[],
  seen: string[],
  smart?: SmartHook,
): Promise<ActionResult<ImportResult>> {
  const table = parseCsv(text, sent.headerRow);
  if (!table.ok) return table;
  const mapping = withStageValues(table.data.rows, sent);
  const checked = checkRows(table.data, mapping);
  if (!checked.ok) return checked;
  const valid = checked.data.filter((r) => r.errors.length === 0);
  const errored = checked.data.length - valid.length;

  const validRows = new Set(valid.map((r) => r.row));
  if (skip.some((row) => !validRows.has(row))) return { ok: false, error: "The import choices don't match this file. Review it again." };
  const skipped = new Set(skip);
  const days = mapping.followUpDays ?? 0;
  const { dayString, localMidnight } = await datesOf(tenant.workspaceId);
  const comeBack = days > 0 ? localMidnight(addDays(dayString(await dbNow()), days)) : null;

  return withTenant(tenant, async (tx) => {
    // Two imports into one workspace go one after the other, so the second sees what the first
    // added (and its seen-check refuses it) instead of both passing before either writes.
    await advisoryXactLock(tx, `import:${tenant.workspaceId}`);
    const groups = await findGroups(tx, tenant.workspaceId, valid);
    const seenIds = new Set(seen);
    if (groups.some((g) => g.existing.some((c) => !seenIds.has(c.id)))) {
      return { ok: false, error: "A company that looks like rows in this file was added since your preview. Review the duplicates again." };
    }

    // Grouped the way the review showed them. Every saved name is only loaded when a do-not-contact row is skipped.
    const warned = valid.some((r) => r.doNotContact && skipped.has(r.row));
    const reviewed = warned ? mergeGroups(reviewSources(valid, groups, findContained(valid, await loadSavedNames(tx, tenant.workspaceId)))) : [];
    const toImport = carryDoNotContact(valid, reviewed, skipped);
    const undecided = unreadStatuses(toImport);
    if (undecided) return { ok: false, error: undecided };
    if (closedUnconfirmed(toImport, mapping)) return { ok: false, error: CLOSED_UNCONFIRMED };
    await checkCompanyRoom(tx, tenant.workspaceId, toImport.length);
    const idOf = new Map(toImport.map((r) => [r.row, randomUUID()]));
    const extras = smart ? await smart(tx, toImport) : null;
    if (extras && !extras.ok) return extras;
    const extra = (row: number) => extras?.data.rows.get(row);
    // Companies that come in mid-conversation with no date of their own come back to the queue
    // followUpDays after the import (the database's day), so a club's backlog isn't left dateless.
    const dueOf = (r: CheckedRow): Date | undefined => {
      const own = extra(r.row)?.nextFollowUpAt;
      if (own || !comeBack) return own;
      const stage = r.stage ?? extra(r.row)?.stage;
      return stage && OPEN_STAGES.has(stage) ? comeBack : undefined;
    };

    // Imported look-alikes were chosen on purpose: remember them as separate. A star, not every
    // pair: each imported row with each saved company it looked like, and with the group's first
    // imported row. Worked out before writing, so an import that would record too many is refused
    // whole.
    const flagged = [...groups.map((g) => ({ rows: g.rows, existing: g.existing.map((c) => c.id) })), ...(extras?.data.lookalikes ?? [])];
    const pairs = new Map<string, [string, string]>();
    for (const g of flagged) {
      const imported = g.rows.flatMap((row) => (idOf.has(row) ? [idOf.get(row) as string] : []));
      const [anchor, ...rest] = imported;
      for (const id of imported) for (const other of g.existing) pairs.set(orderedPair(id, other).join("|"), orderedPair(id, other));
      for (const id of rest) pairs.set(orderedPair(id, anchor).join("|"), orderedPair(id, anchor));
      if (pairs.size > IMPORT_MAX_PAIRS) {
        return { ok: false, error: "Too many of these rows look alike to import together. Skip more of the look-alikes, or split the file." };
      }
    }

    // Written in chunks, one after another: one statement at a time on the transaction's connection.
    await inChunks(
      toImport.map((r) => ({
        id: idOf.get(r.row) as string,
        workspaceId: tenant.workspaceId,
        ...r.company,
        ...(extra(r.row) && {
          notes: withNoteLine(r.company.notes ?? null, extra(r.row)?.noteLine),
          stage: extra(r.row)?.stage,
          lastContactedAt: extra(r.row)?.lastContactedAt,
          nextFollowUpAt: extra(r.row)?.nextFollowUpAt,
        }),
        // A stage the person mapped from the status column wins over Smart import's reading.
        ...(r.stage && { stage: r.stage }),
        ...(dueOf(r) && { nextFollowUpAt: dueOf(r) }),
        nameKey: nameKey(r.company.name),
        domainKey: domainKey(r.company.website),
      })),
      (data) => tx.company.createMany({ data }),
    );
    await inChunks(
      toImport.flatMap((r) => {
        // Smart import's contact is only ever set for a row with none, or with a stand-in named from
        // the email, and it carries that email (lib/smart-import/commit.ts).
        const contact = extra(r.row)?.contact ?? r.contact;
        return contact ? [{ workspaceId: tenant.workspaceId, companyId: idOf.get(r.row) as string, ...contact }] : [];
      }),
      (data) => tx.contact.createMany({ data }),
    );
    await inChunks(
      [...pairs.values()].map(([companyAId, companyBId]) => ({ workspaceId: tenant.workspaceId, companyAId, companyBId, decidedById: tenant.userId })),
      (data) => tx.companyPairDecision.createMany({ data, skipDuplicates: true }),
    );

    const stages: Partial<Record<Stage, number>> = {};
    for (const r of toImport) {
      const stage = r.stage ?? extra(r.row)?.stage ?? "NOT_CONTACTED";
      stages[stage] = (stages[stage] ?? 0) + 1;
    }
    return { ok: true, data: { imported: toImport.length, skipped: skipped.size, errored, stages } };
  });
}

const OPEN_STAGES = new Set<Stage>(["CONTACTED", "REPLIED", "IN_CONVERSATION"]);

// At most this many look-alike pairs are remembered by one import.
const IMPORT_MAX_PAIRS = 5000;
const CHUNK = 500;

async function inChunks<T>(items: T[], write: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < items.length; i += CHUNK) await write(items.slice(i, i + CHUNK));
}
