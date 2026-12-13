import { checkBullet, checkSentence, type BulletReadOutput, type CardsReadOutput, type ArchiveReadOutput } from "@/lib/capsule/check";
import { ARCHIVE_SENTENCES_MAX, BULLET_QUOTE_MIN, BULLET_TEXT_MAX, type Section } from "@/lib/capsule/limits";
import type { PromptCompany, SentNote } from "@/lib/capsule/notes";
import { monthsIn } from "@/lib/capsule/support";

// The try-it workspace's Time Capsule: relationship cards (CAPSULE_CARDS) and Ask the Archive
// (ARCHIVE_ASK). Pure. A card restates each company's own notes, one sentence of a note per bullet,
// filed under the section its words point to; an answer quotes the notes that hold the question's
// words. Each bullet and sentence is run through the feature's own checks (lib/capsule/check.ts)
// before it is offered, so only ones a person would see are sent back, and code checks them again.

const BULLETS_PER_COMPANY = 4;

// The note's sentences, each cut to fit a bullet at a word boundary (a cut piece is still the
// note's own words, so it is still a quote).
function sentencesOf(text: string, max = BULLET_TEXT_MAX): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= BULLET_QUOTE_MIN && /\p{L}/u.test(s))
    .map((s) => (s.length <= max ? s : s.slice(0, s.lastIndexOf(" ", max)).replace(/[,;:]$/, "").trim()))
    .filter((s) => s.length >= BULLET_QUOTE_MIN);
}

// Which section a sentence belongs in, from its own words.
function sectionOf(sentence: string): Section {
  const s = sentence.toLowerCase();
  // "Owen prefers afternoon calls", "Dana introduced us to ...": a person at the company.
  const person = /^[A-Z][a-z]+ (?:said|says|was|is|helped|introduced|offered|loved|liked|wants|asked|forwarded|prefers)\b/.test(sentence);
  if (/\b(?:don'?t|do not|avoid|never|too pushy|went wrong|annoyed|bounced)\b/.test(s)) return "avoid";
  if (/\b(?:promis\w*|agreed to|will send|we owe|owe them)\b/.test(s)) return "promises";
  if (/\b(?:follow up|follow-up|next step|check back|reach out again|circle back|ask again|send the|call back)\b/.test(s)) return "next";
  if (/\b(?:replied|said yes|committed|interested|loved|liked|worked|signed|approved)\b/.test(s)) return "worked";
  if (/\b(?:prefers?|afternoons?|mornings?|best time|weekdays?)\b/.test(s)) return "timing";
  if (person || /\b(?:friendly|helpful|champion|introduced|connected us|supportive|recommended)\b/.test(s)) return "champions";
  if (/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|winter|budget|cycle|quarter)\b/.test(s)) return "timing";
  return "worked";
}

export function scriptedCards(companies: readonly PromptCompany[], sent: ReadonlyMap<string, SentNote>): CardsReadOutput {
  return {
    companies: companies.map((company) => {
      const bullets: BulletReadOutput[] = [];
      for (const note of company.notes) {
        // A short log line ("First email.") says nothing a card needs.
        for (const sentence of sentencesOf(note.text).filter((x) => x.length >= 20)) {
          if (bullets.length >= BULLETS_PER_COMPANY) break;
          const section = sectionOf(sentence);
          const month = section === "next" ? (monthsIn(sentence, { written: false })[0] ?? null) : null;
          const bullet: BulletReadOutput = { section, text: sentence, noteId: note.id, quote: sentence, month };
          if (checkBullet(bullet, company.companyId, sent).ok) bullets.push(bullet);
        }
      }
      return { company: company.key, bullets };
    }),
  };
}

// The sentence of each note that holds the most of the question's words, at most five, each
// citing its note and quoting itself. Nothing that passes means "the notes don't answer that".
export function scriptedArchive(terms: readonly string[], notes: readonly SentNote[]): ArchiveReadOutput {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const hits = (s: string) => terms.filter((t) => s.toLowerCase().includes(t)).length;
  const sentences: ArchiveReadOutput["sentences"] = [];
  for (const note of notes) {
    if (sentences.length >= ARCHIVE_SENTENCES_MAX) break;
    const best = sentencesOf(note.text, 200)
      .map((s) => ({ s, n: hits(s) }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)[0];
    if (!best) continue;
    // Named after its company when the checks allow it, as the bare note sentence otherwise.
    const named = note.companyName ? `${note.companyName}: ${best.s}` : best.s;
    const item = [named, best.s].map((text) => ({ text, noteIds: [note.id], quote: best.s })).find((x) => checkSentence(x, byId).ok);
    if (item) sentences.push(item);
  }
  return { found: sentences.length > 0, sentences };
}
