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
// A cell with no letters or digits (a tick, "$$", "??") keeps what it has, so it is still a status to
// decide. Only dashes mean an empty cell, as in the other columns (lib/csv.ts FILLER).
export const statusKey = (cell: string) => {
  // A status is a few words; the cut keeps a page-long cell away from the patterns below.
  const whole = cell.trim().slice(0, STATUS_VALUE_MAX * 4).toLowerCase().replace(/\s+/g, " ");
  const plain = whole.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return (plain || (/^[-\u2013\u2014 ]*$/.test(whole) ? "" : whole)).slice(0, STATUS_VALUE_MAX);
};

// A do-not-contact line anywhere in a row's cells, found by code: the words that say it, or null.
const DO_NOT_CONTACT =
  /\b(?:do\s*n[o']?t|don't|dont|never)\s+(?:contact|e-?mail|reach\s+out|call|pitch|ask)\b|\basked\s+(?:us\s+)?(?:to\s+)?(?:stop|not\s+to)\b|\bstop\s+(?:contacting|e-?mailing|reaching\s+out)\b|\bunsubscribe(?:d)?\b|\bremove\s+(?:us|them|me)\s+from\b|\bno\s+more\s+(?:contact|e-?mails?)\b|\bdnc\b/i;
export function findDoNotContact(cell: string): string | null {
  return DO_NOT_CONTACT.exec(cell)?.[0] ?? null;
}

// Money already given ("GAVE $$", "donated", "funded").
const GAVE = /\b(gave|donated|funded|sponsored|pledged|contributed|donor)\b|^((current|past|returning|repeat|title|gold|silver|bronze) )?sponsor(s|ing)?$/;

// Word lists, checked in this order, after do-not-contact: "not contacted" before "contacted", "not confirmed" before
// "confirmed", "no reply" is Contacted before "no" could read as a no, and
// "not interested" is Declined before "interested" reads as a reply. A one-word "yes" or "no" is
// only matched on its own.
const GUESSES: [Stage, RegExp][] = [
  ["NOT_CONTACTED", /\b(not|never|haven.?t|yet to|need to|needs to|to be) (yet |been )*(contact|contacted|email|emailed|sent|started|reached|reach out|called|call)\b/],
  ["NOT_CONTACTED", /\b(potential|possible|prospective|future)\b/],
  ["IN_CONVERSATION", /\bnot (yet )?(committed|confirmed|signed|paid|agreed|received)\b/],
  ["CONTACTED", /\b(no repl(y|ies)|no response|no answer|ghosted|(not|haven.?t|nothing) heard( back)?|waiting (for|on|to hear)|awaiting)\b/],
  ["DECLINED", /\b(unsuccessful|not successful|declined|decline|rejected|reject|no thanks|said no|turned down|denied|lost|not interested|passed|won.?t|can.?t|cannot|unable|not (giving|sponsoring|donating|funded))\b|^no$|^[\u274c\u2716\u2717\u2718\u{1f44e}]/u],
  ["COMMITTED", /\b(successful|success|committed|confirmed|sponsored|secured|won|paid|signed|agreed|received)\b|^yes$/],
  ["COMMITTED", GAVE],
  // Money with a tick ("$500 \u2705"), or a tick alone.
  ["COMMITTED", /\$.*[\u2705\u2713\u2714\u2611]|^[\u2705\u2713\u2714\u2611]\ufe0f?$/],
  ["IN_CONVERSATION", /\b(meeting|mtg|call|zoom|demo|visit|chat) (is |was )?(scheduled|booked|set|planned|confirmed|on)\b|\b(scheduled|booked) (a |the )?(meeting|mtg|call|zoom|demo|visit|chat)\b|\bmtg\b/],
  ["IN_CONVERSATION", /\b(in conversation|in talks|talking|meeting|negotiating|negotiation|discussing)\b/],
  ["REPLIED", /\b(replied|reply|responded|response|answered|interested|got back)\b/],
  ["CONTACTED", /\b(sent|emailed|contacted|reached out|applied|follow ?up|followed up|waiting|called|messaged)\b/],
  ["NOT_CONTACTED", /\b(to do|todo|not contacted|not started|new|idea|prospect|planned|not yet)\b/],
];

// The stage a status value most likely means, or null when the words say nothing code recognises.
export function guessStage(cell: string): Stage | null {
  const key = statusKey(cell);
  if (!key) return null;
  if (findDoNotContact(key)) return "DECLINED";
  // The symbols at the ends count too ("$500 \u2705"), so the cell is tried after its words.
  const whole = cell.trim().slice(0, STATUS_VALUE_MAX).toLowerCase();
  return GUESSES.find(([, pattern]) => pattern.test(key))?.[0] ?? GUESSES.find(([, pattern]) => pattern.test(whole))?.[0] ?? null;
}

// Why a suggestion deserves a second look, shown beside it while it is still the one chosen.
export function guessNote(cell: string, stage: Stage | null): string | null {
  if (!stage || guessStage(cell) !== stage) return null;
  const key = statusKey(cell);
  if (stage === "DECLINED" && findDoNotContact(key)) return "Reads as do not contact. Declined keeps anyone from claiming it.";
  if (stage === "COMMITTED" && (GAVE.test(key) || cell.includes("$"))) return "Reads as money already given. If you are asking them again this year, choose Not contacted.";
  return null;
}

// Every distinct status value in the column (by statusKey), with how many rows have it and code's
// guess. Null when the column has more distinct values than STATUS_VALUES_MAX.
export type StatusValue = { key: string; label: string; count: number; guess: Stage | null };
export function statusValues(column: number, rows: { cells: string[] }[]): StatusValue[] | null {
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
  return [...seen].map(([key, v]) => ({ key, label: v.label, count: v.count, guess: guessStage(v.label) })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export const isStage = (value: string): value is Stage => (STAGES as readonly string[]).includes(value);
