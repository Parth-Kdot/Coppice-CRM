// Which row of a sheet holds its column names, in plain code (lib/csv.ts parseCsv uses it, and the
// importer's "rows to fix" download). Real trackers often start with a title ("Sponsor Tracker
// 2025-26"), a note to the team or blank rows, so the first row with anything in it isn't always it.

// Only the first rows are looked at: a header further down is for the person to point at.
const LOOK_AT = 10;
// Long enough for any header or title; nothing past it helps to recognise one.
const CELL_MAX = 60;

const filled = (cells: string[]) => cells.reduce((n, c) => (c.trim() === "" ? n : n + 1), 0);
export const blankRow = (cells: string[]) => cells.every((c) => c.trim() === "");
const words = (cell: string) => cell.slice(0, CELL_MAX).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// A word a column name is usually made of.
const HEADER_WORD = /\b(company|organi[sz]ation|org|sponsor|business|employer|name|e ?mail|website|web site|url|industry|sector|category|contact|poc|phone|notes?|comments?|status|stage|date|amount|type|owner|title|address)\b/;
// A whole cell that is the company column's name and nothing else ("Company", "Sponsor name").
const NAME_HEADER = /^(company|organi[sz]ation|org|sponsor|business|employer)( name)?$|^name$/;
const headerWords = (cells: string[]) => cells.filter((c) => c.trim().length <= CELL_MAX && !/[@]|:\/\//.test(c) && HEADER_WORD.test(words(c))).length;

// The index of the header row, or -1 when every row is blank. A row passes for the header when it
// fills at least half as many cells as the sheet's rows usually do; a title fills one or two. When
// that row has no word a header usually has and one just below it is mostly such words, the lower
// one is taken.
export function findHeaderRow(rows: string[][]): number {
  const seen: number[] = [];
  for (let i = 0; i < rows.length && seen.length < LOOK_AT * 2; i++) if (!blankRow(rows[i])) seen.push(i);
  if (seen.length === 0) return -1;
  const counts = seen.map((i) => filled(rows[i])).sort((a, b) => a - b);
  const usual = counts[Math.floor(counts.length / 2)];
  const top = seen.slice(0, LOOK_AT);
  const fits = (i: number) => {
    const n = filled(rows[i]);
    if (usual < 2) return true;
    return n === 1 ? rows[i].some((c) => NAME_HEADER.test(words(c))) : n * 2 >= usual;
  };
  const first = top.find(fits) ?? seen[0];
  if (headerWords(rows[first]) > 0) return first;
  const better = top.find((i) => i > first && headerWords(rows[i]) >= 3 && headerWords(rows[i]) * 2 > filled(rows[i]));
  return better ?? first;
}
