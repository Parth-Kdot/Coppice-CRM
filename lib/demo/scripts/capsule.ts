import { holdsWord, isDuplicateFlag } from "@/lib/capsule/words";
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
  // "In-kind: 10 seats of CFD software", "Raul needs final CAD by Nov 1": what one side gives, or is owed.
  if (/^in-kind\b|\b(?:promis\w*|agreed to|will send|we owe|owe them)\b|\bneeds\b.*\bby\b/.test(s)) return "promises";
  if (/\b(?:follow up|follow-up|next step|check back|reach out again|circle back|ask again|send the|call back)\b/.test(s)) return "next";
  if (/\b(?:replied|said yes|committed|interested|loved|liked|worked|signed|approved)\b/.test(s)) return "worked";
  if (/\b(?:prefers?|afternoons?|mornings?|best time|weekdays?)\b/.test(s)) return "timing";
  if (person || /\b(?:friendly|helpful|champion|introduced|connected us|supportive|recommended)\b/.test(s)) return "champions";
  if (/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|winter|budget|cycle|quarter)\b/.test(s)) return "timing";
  return "worked";
}

// A shorter wording for a note that lists what a company gave, so the sample shows a summary beside
// its quote: "Committed $2,000 in cloud credits for the dashboards." is "They committed $2,000 in
// cloud credits." A sentence with a condition in it keeps every word.
const GIVING = /^(Committed|Gave|Offered|Renewed|Lent|Donated) (.+?)(?:[:;]|,\s| for (?:the|a|our)\b|\.$)/;
function shorter(sentence: string): string {
  const said = /\b(?:but|if|unless|not|until|only)\b/i.test(sentence) ? null : GIVING.exec(sentence);
  return said ? `They ${said[1].toLowerCase()} ${said[2]}.` : sentence;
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
          const bullet = [shorter(sentence), sentence]
            .map((text): BulletReadOutput => ({ section, text, noteId: note.id, quote: sentence, month }))
            .find((b) => checkBullet(b, company.companyId, sent).ok);
          if (bullet) bullets.push(bullet);
        }
      }
      return { company: company.key, bullets };
    }),
  };
}

// A plain answer from the notes that best match the question's words, in the shape a model would
// send. Words count only as whole words (plurals too), and a note's company name counts, so "our
// contact at Voltline Motors" finds Voltline's notes and never "Motorsport". Only the best-matching
// notes are used: when any note holds two or more of the words, notes holding just one are left
// out, so a stray word ("contact", "test") can't pull in another company. It opens with one sentence
// that says whose notes these are (unless code already leads with a direct answer), then quotes the sentence of each note that holds the most of the
// words. A note that only flags a possible duplicate is skipped. Nothing that passes means "the
// notes don't answer that".
// What a question does with its subject ("who prefers LinkedIn", "who likes photos").
const ASKING_VERBS = new Set("prefer prefers preferred like likes liked love loves need needs use uses used answer answers say mention mentioned".split(" "));

export function scriptedArchive(asked: readonly string[], notes: readonly SentNote[], options: { hasLead?: boolean; prefer?: readonly string[] } = {}): ArchiveReadOutput {
  // The subject finds the notes; the verb counts only when no note holds the subject.
  const subject = asked.filter((t) => !ASKING_VERBS.has(t));
  const terms = subject.some((t) => notes.some((n) => holdsWord(n.text, t) || holdsWord(n.companyName ?? "", t))) ? subject : asked;
  const byId = new Map(notes.map((n) => [n.id, n]));
  const textHits = (text: string) => terms.filter((t) => holdsWord(text, t)).length;
  // A sentence that names one of the people asked about ("Dana answers email on Mondays") is worth a
  // word more than one that doesn't.
  const sentenceHits = (text: string) => textHits(text) + ((options.prefer ?? []).some((w) => holdsWord(text, w)) ? 1 : 0);
  const scored = notes
    .filter((note) => !isDuplicateFlag(note.text))
    .map((note) => ({ note, score: terms.filter((t) => holdsWord(note.text, t) || holdsWord(note.companyName ?? "", t)).length }))
    .filter((x) => x.score > 0);
  const top = Math.max(0, ...scored.map((x) => x.score));
  const best = scored.filter((x) => x.score >= Math.min(2, top)).sort((a, b) => b.score - a.score);

  const picked: { note: SentNote; sentence: string }[] = [];
  for (const { note } of best) {
    if (picked.length >= ARCHIVE_SENTENCES_MAX - 1) break;
    const choices = sentencesOf(note.text, 200).filter((x) => x.length >= 20);
    // The sentence holding most of the words; a note found by its company's name alone gives its
    // first full sentence.
    const sentence = choices.map((x) => ({ x, n: sentenceHits(x) })).sort((a, b) => b.n - a.n)[0]?.x;
    if (sentence) picked.push({ note, sentence });
  }

  const sentences: ArchiveReadOutput["sentences"] = [];
  const companies = [...new Set(picked.flatMap((p) => (p.note.companyName ? [p.note.companyName] : [])))];
  if (!options.hasLead && picked.length > 0 && companies.length > 0) {
    const named = companies.length === 1 ? companies[0] : companies.length === 2 ? `${companies[0]} and ${companies[1]}` : `${companies.slice(0, -1).join(", ")} and ${companies.at(-1)}`;
    const lead = {
      text: `The closest notes are about ${named}.`,
      noteIds: picked.map((p) => p.note.id),
      quote: picked[0].sentence,
    };
    if (checkSentence(lead, byId).ok) sentences.push(lead);
  }
  for (const { note, sentence } of picked) {
    // Named after its company when the answer covers several and the checks allow it, as the bare note
    // sentence otherwise (the footnote names the company too).
    const item = [note.companyName && companies.length > 1 ? `${note.companyName}: ${sentence}` : sentence, sentence]
      .map((text) => ({ text, noteIds: [note.id], quote: sentence }))
      .find((x) => checkSentence(x, byId).ok);
    if (item) sentences.push(item);
  }
  return { found: sentences.length > 0, sentences };
}
