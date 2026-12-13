// Whole-word matching for Ask the Archive (lib/capsule/archive.ts) and its demo script.

const escapeRegExp = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whether the term is in the text as a word of its own, or as its plural ("test" in "tests"), never
// inside a longer word ("motors" in "motorsport", "art" in "party").
export function holdsWord(text: string, term: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?:s|es)?(?![\\p{L}\\p{N}])`, "iu").test(text);
}

// A note that only records a possible duplicate ("May be the same company as ...", "flagged it as a
// possible duplicate"). It says nothing about the sponsor, so the demo archive never answers from it.
export function isDuplicateFlag(text: string): boolean {
  return /\bpossible duplicate\b|\bmay be the same company\b|\bsame company as\b/i.test(text);
}
