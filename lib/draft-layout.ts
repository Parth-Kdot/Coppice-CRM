import { nameKey } from "@/lib/duplicates";

// How an AI draft is laid out as an email, whatever the model sent: the greeting on its own line, a
// blank line between paragraphs, and the sign-off on lines of its own. Works on the text while it
// still says {{firstName}}, {{senderName}} and {{orgName}} (lib/drafts.ts fills them in after), and
// changes only line breaks, a missing sign-off, and the one sentence that names the company.
// Pure, so tests/draft-layout.test.ts can hold it to odd replies.

const token = (name: string) => `\\{\\{\\s*${name}\\s*\\}\\}`;
const SENDER = new RegExp(token("senderName"));
const ORG = new RegExp(token("orgName"));
const GREETING = new RegExp(`^(?:hi|hello|dear)\\s+${token("firstName")}\\s*[,!:.]*\\s*`, "i");
const SIGN_OFF = "{{senderName}}\n{{orgName}}";

// "Thanks," or "Best regards" at the very end of the text before the sender's name.
const CLOSING = /(?:^|(?<=[.!?\n]))\s*((?:many thanks|thanks so much|thanks again|thanks|thank you|all the best|best wishes|best regards|kind regards|warm regards|best|regards|sincerely|warmly|cheers)[,.!]?)\s*$/i;

// A full stop after one of these doesn't end a sentence.
const ABBREVIATION = /(?:\b(?:mr|mrs|ms|dr|prof|inc|co|corp|ltd|st|vs|no|e\.g|i\.e|approx)|\b[a-z])\.$/i;

function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.split(/(?<=[.!?])\s+(?=[\p{Lu}{"“])/u)) {
    const last = out[out.length - 1];
    if (last !== undefined && ABBREVIATION.test(last)) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
}

// One run-on paragraph as short ones: two sentences at a time, with a closing question on its own.
function split(paragraph: string): string[] {
  const all = sentences(paragraph);
  if (all.length < 3) return [paragraph];
  const ask = all[all.length - 1].endsWith("?") ? all.pop() : undefined;
  const out: string[] = [];
  for (let i = 0; i < all.length; i += 2) out.push(all.slice(i, i + 2).join(" "));
  return ask ? [...out, ask] : out;
}

function paragraphs(text: string): string[] {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  if (blocks.length > 1) return blocks;
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  // Single line breaks were meant as paragraphs, unless the lines are a list.
  if (lines.length > 1) return lines.some((l) => /^(?:[-*•]|\d+[.)])\s/.test(l)) ? [lines.join("\n")] : lines;
  return lines.flatMap(split);
}

// Where the sign-off starts: the last line that is only the sender's name, or the last mention of it
// when nothing but the organization's name or a short title follows.
function signature(text: string): { before: string; lines: string[] } {
  const rows = text.split("\n");
  const own = rows.findLastIndex((row) => SENDER.test(row) && row.replace(SENDER, "").trim().replace(/[,.]$/, "") === "");
  if (own >= 0) return { before: rows.slice(0, own).join("\n"), lines: rows.slice(own).map((l) => l.trim()) };
  const at = [...text.matchAll(new RegExp(SENDER, "g"))].at(-1)?.index;
  if (at === undefined) return { before: text, lines: [] };
  const tail = text.slice(at);
  const rest = tail.replace(SENDER, "").replace(ORG, "").trim();
  // Words follow it ("I'm {{senderName}} from {{orgName}}. We build ..."): that is no sign-off.
  if (rest.length > 60 || /[.!?]\s*\S/.test(rest)) return { before: text, lines: [] };
  return { before: text.slice(0, at), lines: tail.split(new RegExp(`\\n|\\s*[,|]\\s*|\\s+[–—-]\\s+|\\s+(?=${token("orgName")})`)).map((l) => l.trim()) };
}

export function layOut(raw: string): string {
  const text = raw.replace(/\r\n?/g, "\n").replace(/\\n/g, "\n").trim();
  const { before, lines } = signature(text);
  const body = before.replace(GREETING, "").trim();
  const closing = body.match(CLOSING)?.[1];
  const main = closing ? body.slice(0, body.length - body.match(CLOSING)![0].length).trim() : body;
  const signed = lines.length > 0 ? lines.join("\n").replace(/^(.*\}\})[,.]$/m, "$1") : SIGN_OFF;
  const withOrg = ORG.test(signed) ? signed : signed.replace(SENDER, SIGN_OFF);
  return ["Hi {{firstName}},", ...paragraphs(main), `${closing ? `${closing}\n` : ""}${withOrg.trim()}`].join("\n\n");
}

// Whether the text names the company, with or without its "Inc." or "Co".
export function namesCompany(text: string, company: string): boolean {
  const key = nameKey(company);
  return key !== "" && ` ${nameKey(text)} `.includes(` ${key} `);
}

// A draft that never says who it is to reads as a mass email, so one plain sentence that does goes
// in near the top. A follow-up opens on the earlier exchange instead, so its subject names the company.
export function nameCompany(draft: { subject: string; body: string }, company: string, kind: "FIRST_TOUCH" | "FOLLOW_UP"): { subject: string; body: string } {
  const name = company.trim();
  if (namesCompany(draft.body, name) || (kind === "FOLLOW_UP" && namesCompany(draft.subject, name))) return draft;
  if (kind === "FOLLOW_UP") return { ...draft, subject: `${name}: ${draft.subject}` };
  const [greeting, first, ...rest] = draft.body.split("\n\n");
  // An opening that already says who is writing is followed by the company, not introduced again.
  if (rest.length > 1 && ORG.test(first) && !first.endsWith("?")) {
    return { ...draft, body: [greeting, first, `We'd like to talk with ${name} about sponsoring us.`, ...rest].join("\n\n") };
  }
  return { ...draft, body: [greeting, `I'm writing to ${name} on behalf of {{orgName}}.`, first, ...rest].join("\n\n") };
}
