import type PapaParse from "papaparse";

// A sheet's text as rows of cells: a file's (commas or semicolons, read by Papa Parse) or cells copied
// from Google Sheets or Excel (tabs, read here). Shared by the import (lib/csv.ts) and the browser's
// "Download these rows" (components/importer/result.tsx), so both split a file into the same rows.

// Copied cells: most of the first lines hold a tab. A CSV with a stray tab in a note does not.
const LOOK_AT = 20;
export function isTabbed(text: string): boolean {
  const lines = text.split(/\r\n|\n|\r/, LOOK_AT * 2).filter((l) => l.trim() !== "" || l.includes("\t")).slice(0, LOOK_AT);
  return lines.filter((l) => l.includes("\t")).length * 2 > lines.length;
}

// Google Sheets and Excel put copied cells on the clipboard with a tab between cells and a line break
// between rows. A cell that holds a tab or a line break itself is wrapped in quote marks, with each
// quote mark inside it doubled; whether a cell that only starts with a quote mark is wrapped depends
// on the program. So a quote mark at the start of a cell opens a wrapped cell only when one closes it
// right before a tab, a line break or the end. Any other quote mark is text: "maybe next year" - try
// Aug stays as typed.
export function parseTabbed(text: string): string[][] {
  const rows: string[][] = [[]];
  // Where a search for a closing quote mark ran out of text: none of the later ones finds one either.
  let noClose = false;
  let at = 0;
  for (;;) {
    let cell: string | null = null;
    if (text[at] === '"' && !noClose) {
      const end = closingQuote(text, at + 1);
      if (end === text.length) noClose = true;
      else if (end >= 0) {
        cell = text.slice(at + 1, end).replaceAll('""', '"');
        at = end + 1;
      }
    }
    if (cell === null) {
      let end = at;
      while (end < text.length && text[end] !== "\t" && text[end] !== "\n" && text[end] !== "\r") end++;
      cell = text.slice(at, end);
      at = end;
    }
    rows[rows.length - 1].push(cell);
    if (at >= text.length) return rows;
    const separator = text[at];
    at += separator === "\r" && text[at + 1] === "\n" ? 2 : 1;
    if (separator !== "\t") rows.push([]);
  }
}

// The index of the quote mark that closes a wrapped cell, -1 when the first single one is followed by
// more text (so the cell was never wrapped), or the text's length when there is none.
function closingQuote(text: string, from: number): number {
  for (let i = text.indexOf('"', from); i >= 0; i = text.indexOf('"', i)) {
    if (text[i + 1] === '"') i += 2;
    else return i + 1 === text.length || /[\t\r\n]/.test(text[i + 1]) ? i : -1;
  }
  return text.length;
}

export type SheetRows = { data: string[][]; quoteErrorAt: number | null };
export function sheetRows(papa: typeof PapaParse, raw: string): SheetRows {
  const text = raw.replace(/^\uFEFF/, "");
  if (isTabbed(text)) return { data: parseTabbed(text), quoteErrorAt: null };
  const parsed = papa.parse<string[]>(text, { skipEmptyLines: false });
  // Papa Parse always says which record a quote error is in (0 is the first row).
  return { data: parsed.data, quoteErrorAt: (parsed.errors.find((e) => e.type === "Quotes")?.row as number | undefined) ?? null };
}
