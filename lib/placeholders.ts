// The names in an AI draft. The model writes {{firstName}}, {{senderName}} and {{orgName}}, and
// code fills them in, so the drafting prompt carries placeholders, not names. Before saved text that
// holds names goes back to the AI (an edited draft for the Claim Checker, an earlier draft's subject
// in a follow-up prompt), unfill() turns the names back into placeholders.

export const PLACEHOLDERS = ["firstName", "senderName", "orgName"] as const;
export type Names = Record<(typeof PLACEHOLDERS)[number], string>;

// Role mailboxes: an address that reaches a desk, not a person.
const INBOX_WORDS = new Set([
  "info", "mail", "email", "hello", "hi", "contact", "contacts", "contactus", "admin", "office", "team", "sponsor", "sponsors",
  "sponsorship", "sponsorships", "marketing", "support", "general", "inquiries", "enquiries", "inquiry", "enquiry", "engineering",
  "opportunities", "partnerships", "partners", "community", "events", "careers", "jobs", "recruiting", "hr", "giving", "donations",
  "foundation", "grants", "media", "press", "pr", "sales", "service", "customerservice", "feedback", "noreply", "no-reply", "webmaster",
  "outreach", "communications", "comms", "corporate", "corp", "relations", "students", "university", "campus", "talent", "help", "orders",
  "responsibility", "csr", "memberservices", "accounts", "billing", "reception", "investors", "ir",
]);
// Desk words run together in one mailbox ("communitypartnerships", "sponsorshipdonations",
// "memberservices"). Only stems no first name contains, so "Grant" or "Marc" still read as people.
const INBOX_STEMS = ["sponsor", "donation", "partnership", "community", "service", "responsib", "relations", "marketing", "foundation", "recruit", "outreach", "communicat", "inquir", "enquir", "support", "careers"];
const isInbox = (word: string) => {
  const w = word.toLowerCase().replace(/[^a-z-]/g, "");
  return INBOX_WORDS.has(w) || INBOX_STEMS.some((stem) => w.includes(stem));
};
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

// The name to give a contact that came with only an email (an import with no name column).
//   tanya.stuart@x.com    "Tanya Stuart" (two or more letter parts read as a person's name)
//   info@x.com            "Info inbox"   (a role mailbox reaches a desk, and is named as one)
//   engineering@x.com     "Engineering inbox"
//   amazon-ir@amazon.com  "Amazon IR inbox" (the company's own name marks a desk too)
//   tor@x.com             "Tor"          (one word that is not a desk: most likely a first name)
// Digits, plus tags and odd parts fall back to the mailbox as written, so nothing is invented.
export function nameFromEmail(email: string): string {
  const [mailbox = "", domain = ""] = email.trim().split("@");
  const base = mailbox.split("+")[0];
  const parts = base.split(/[._-]+/).filter(Boolean);
  if (parts.length === 0) return mailbox;
  // The company's own name in the mailbox (amazon-ir@amazon.com) marks a desk too.
  const company = domain.split(".")[0]?.toLowerCase();
  const desk = (p: string) => isInbox(p) || p.toLowerCase() === company;
  // Short desk words read as initials: "Amazon IR inbox", "HR inbox".
  const deskWord = (p: string) => (p.length <= 2 ? p.toUpperCase() : capital(p));
  if (parts.every((p) => /^[a-z]+$/i.test(p))) {
    if (parts.some(desk)) return `${parts.map(deskWord).join(" ")} inbox`;
    if (parts.length >= 2 && parts.every((p) => p.length >= 2)) return parts.map(capital).join(" ");
    if (parts.length === 1 && parts[0].length >= 2) return capital(parts[0]);
  }
  return mailbox;
}

// The first name to greet a contact by, or null when there is none worth using. A contact imported
// with only an email is named from it (nameFromEmail above), and a draft that greets "Hi Info inbox,"
// or "Hi mail," reads as spam. So a name that is a desk ("... inbox"), holds an @, is a shared-inbox
// word, or is exactly the mailbox counts as no name, and the greeting says "there". A real name
// typed with a capital ("Hank" for hank@globex.com), or a person's name read from the address
// ("Tanya Stuart" from tanya.stuart@), greets by its first word.
export function greetingName(contact: { name: string; email?: string | null } | null | undefined): string | null {
  const name = contact?.name.trim() ?? "";
  const first = name.split(/\s+/)[0] ?? "";
  if (!first || first.includes("@") || isInbox(first) || /\sinbox$/i.test(name)) return null;
  const mailbox = contact?.email?.trim().split("@")[0];
  if (mailbox && name === mailbox) return null;
  return first;
}

export const fill = (text: string, names: Names) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: keyof Names) => names[key]);

// Longest name first, so "Sam Lee" is replaced before "Sam". A null name is left alone: with no
// contact the greeting says "there", which must not turn every "there" into a placeholder.
// Whole words only: a contact named "Ed" leaves "Education" and "Edison" as they are (a letter or
// digit on either side means the name is part of another word).
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function unfill(text: string, names: Partial<Record<keyof Names, string | null>>): string {
  const pairs = Object.entries(names)
    .filter((pair): pair is [string, string] => Boolean(pair[1]?.trim()))
    .sort((a, b) => b[1].length - a[1].length);
  return pairs.reduce(
    (out, [key, value]) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, "gu"), () => `{{${key}}}`),
    text,
  );
}

// Templates may use only the three placeholders above, so whatever fills them in later
// (an officer by hand, or the drafter) knows every one. Returns what is wrong, or null if nothing is.
export function placeholderProblem(text: string): string | null {
  const unknown = [...new Set([...text.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1].trim()))].filter(
    (key) => !(PLACEHOLDERS as readonly string[]).includes(key),
  );
  if (unknown.length > 0) {
    const list = unknown.map((key) => `{{${key}}}`).join(", ");
    return `Templates can only use {{firstName}}, {{senderName}} and {{orgName}}. Fix ${list}.`;
  }
  if (/\{\{|\}\}/.test(text.replace(/\{\{[^{}]*\}\}/g, ""))) return "A placeholder isn't closed. Write it like {{firstName}}.";
  return null;
}
