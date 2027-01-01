import type { Stage } from "@/generated/prisma/enums";
import { STAGES } from "@/lib/limits";

// A tracker's Status column read as stages on import (lib/csv.ts). Code guesses what each status
// word means ("Sent" is Contacted, "Successful" is Committed), the import page shows every guess
// for the person to change, and nothing is imported as Committed or Declined unless they tick that
// they mean it. No model reads the cells: this is a plain word list.

// A header that names a status or stage column.
export const STATUS_HEADER = /\b(status|stage|progress|outcome|result)\b/;
// Looser wordings ("Where we're at", "Last update", "Response"): read as a status only when most of
// the column's values are one (lib/csv.ts stageColumn).
export const LOOSE_STATUS_HEADER = /\b(state|updates?|response|replied|contacted|where we|where are we|where they|where it)\b/;

// The most distinct status values one import maps. A real Status column has a handful; a column
// with hundreds of different cells is notes, not a status.
export const STATUS_VALUES_MAX = 40;
export const STATUS_VALUE_MAX = 80;

// Lower case, single spaces, no punctuation at the ends: the key a status value is mapped by.
export const statusKey = (cell: string) =>
  cell
    // A status is a few words; the cut keeps a page-long cell away from the patterns below.
    .trim()
    .slice(0, STATUS_VALUE_MAX * 4)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .slice(0, STATUS_VALUE_MAX);

// Word lists, checked in this order: "not contacted" before "contacted", "not confirmed" before
// "confirmed", "no reply" is Contacted before "no" could read as a no, and
// "not interested" is Declined before "interested" reads as a reply. A one-word "yes" or "no" is
// only matched on its own.
const GUESSES: [Stage, RegExp][] = [
  ["NOT_CONTACTED", /\b(not|never|haven.?t|yet to|need to|needs to|to be) (yet |been )*(contact|contacted|email|emailed|sent|started|reached|reach out|called|call)\b/],
  ["IN_CONVERSATION", /\bnot (yet )?(committed|confirmed|signed|paid|agreed|received)\b/],
  ["CONTACTED", /\b(no repl(y|ies)|no response|no answer|ghosted|(not|haven.?t|nothing) heard( back)?|waiting (for|on|to hear)|awaiting)\b/],
  ["DECLINED", /\b(unsuccessful|not successful|declined|decline|rejected|reject|no thanks|said no|turned down|denied|lost|not interested|passed|won.?t|can.?t|cannot|unable)\b|^no$/],
  ["COMMITTED", /\b(successful|success|committed|confirmed|sponsored|secured|won|paid|signed|agreed|received)\b|^yes$/],
  ["IN_CONVERSATION", /\b(in conversation|in talks|talking|meeting|negotiating|negotiation|discussing)\b/],
  ["REPLIED", /\b(replied|reply|responded|response|answered|interested|got back)\b/],
  ["CONTACTED", /\b(sent|emailed|contacted|reached out|applied|follow ?up|followed up|waiting|called|messaged)\b/],
  ["NOT_CONTACTED", /\b(to do|todo|not contacted|not started|new|idea|prospect|planned|not yet)\b/],
];

// The stage a status value most likely means, or null when the words say nothing code recognises.
export function guessStage(cell: string): Stage | null {
  const key = statusKey(cell);
  if (!key) return null;
  return GUESSES.find(([, pattern]) => pattern.test(key))?.[0] ?? null;
}

// Every distinct status value in the column (by statusKey), with how many rows have it and code's
// guess. Null when the column has more distinct values than STATUS_VALUES_MAX.
export function statusValues(column: number, rows: { cells: string[] }[]): { key: string; label: string; count: number; guess: Stage | null }[] | null {
  const seen = new Map<string, { label: string; count: number }>();
  for (const r of rows) {
    const cell = (r.cells[column] ?? "").trim();
    const key = statusKey(cell);
    if (!key) continue;
    const found = seen.get(key);
    if (found) found.count += 1;
    else seen.set(key, { label: cell.slice(0, STATUS_VALUE_MAX), count: 1 });
    if (seen.size > STATUS_VALUES_MAX) return null;
  }
  return [...seen].map(([key, v]) => ({ key, label: v.label, count: v.count, guess: guessStage(key) })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export const isStage = (value: string): value is Stage => (STAGES as readonly string[]).includes(value);
