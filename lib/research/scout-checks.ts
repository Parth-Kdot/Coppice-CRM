import type { ProspectLane } from "@/generated/prisma/enums";
import { matchKey } from "@/lib/ai/text";
import { domainKey, nameKey } from "@/lib/duplicates";
import { cleanLine, cleanQuote, namesPerson } from "@/lib/research/checks";
import { checkUrl, isSameSite } from "@/lib/research/urls";

// The checks on what Prospect Scout's AI call listed (lib/research/scout.ts). Pure: the model's
// reply is untrusted, so anything that fails is dropped, never repaired. A suggestion is kept only
// when its quote is really on one line of the page it cites, the quote names it in whole words,
// it isn't a heading ("Gold Sponsors"), it carries no site or contact detail, and it can't be a
// person's name.

// The most suggestions one run keeps.
export const SCOUT_KEPT_MAX = 50;
// A quote inside a longer line must be at least this long; a shorter one must be the whole line
// (a list entry, or a logo's alt text on its own line).
const QUOTE_IN_LINE_MIN = 12;
const NAME_MIN = 2;
export const NAME_MAX = 120;

// A page as the checks see it: its number in the prompt, where it was fetched from, the stored
// text the AI was shown, and the hosts it links to.
export type ScoutPage = {
  position: number;
  url: string;
  finalUrl: string | null;
  text: string | null;
  lane: ProspectLane;
  flagged: boolean;
  linkHosts: string[];
};

export type RawSuggestion = { page: number; name: string; quote: string };

export type CheckedCandidate = {
  page: number;
  name: string;
  nameKey: string;
  website: string | null;
  domainKey: string | null;
  lane: ProspectLane;
  quote: string;
  flagged: boolean;
};

export type CheckCounts = { found: number; maybePerson: number; dropped: number };

// Words that make up a heading or a tier, never a company on their own: "Gold", "Gold Sponsors",
// "Our Partners", "Platinum Tier", "Community Partners", "Become a sponsor", "Thank you".
const FILLER = new Set(
  (
    "gold silver bronze platinum diamond title tier tiers level levels our community sponsor sponsors sponsored sponsorship partner partners " +
    "supporters supporter friends friend logo logos thank thanks you become a an the and of with to by in for presenting premier " +
    "official proud past current major minor main"
  ).split(" "),
);
const TITLES = new Set(["mr", "mrs", "ms", "mx", "dr", "prof", "professor", "sir", "dame"]);

const words = (text: string) => text.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// The line the quote is on, if any: inside a line when it is long enough, or the whole line.
export function quoteOnLine(quote: string, text: string): boolean {
  if (/[\n\r]/.test(quote)) return false;
  const key = matchKey(quote);
  if (key.length < NAME_MIN) return false;
  for (const line of text.split("\n")) {
    const lineKey = matchKey(line);
    if (lineKey === key) return true;
    if (key.length >= QUOTE_IN_LINE_MIN && lineKey.includes(key)) return true;
  }
  return false;
}

// Whether the quote names the company in whole words, with every digit group of the name ("3M").
export function quoteNames(quote: string, name: string): boolean {
  const key = nameKey(name);
  if (!` ${nameKey(quote)} `.includes(` ${key} `) && !` ${words(quote).join(" ")} `.includes(` ${key} `)) return false;
  return (name.match(/\d+/g) ?? []).every((digits) => quote.includes(digits));
}

const hasTitle = (name: string) => words(name).some((w) => TITLES.has(w));

// A host label (not "www", not the last one) that is the name without spaces, ignoring hyphens in
// the label: morganstanley.com for "Morgan Stanley", duke-energy.com for "Duke Energy",
// careers.acme.com for "Acme". Its index, or -1.
function labelIndex(host: string, name: string): number {
  const squeezed = nameKey(name).replace(/ /g, "");
  if (squeezed.length < NAME_MIN) return -1;
  const labels = host.toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (labels[i] !== "www" && labels[i].replace(/-/g, "") === squeezed) return i;
  }
  return -1;
}

// The company's own site, from a host the page links to: the host from the matching label on
// (careers.acme.com becomes acme.com, acme.co.uk stays acme.co.uk). Never the page's own site, and
// never a host Coppice refuses to read (LinkedIn, people-search sites).
export function siteFor(name: string, linkHosts: string[], pageHosts: string[]): string | null {
  for (const host of linkHosts) {
    const at = labelIndex(host, name);
    if (at < 0 || isSameSite(host, pageHosts)) continue;
    const site = host.toLowerCase().split(".").slice(at).join(".");
    if (checkUrl(`https://${site}/`).ok) return site;
  }
  return null;
}

// Whether a name may be a person's: two ordinary-looking capitalized words ("Jane Doe", "Morgan
// Stanley"), or a title ("Dr. Patel"). Such a name is kept only when the page links to a site named
// after it, and never with a title.
export function personLike(name: string): boolean {
  return hasTitle(name) || namesPerson(name);
}

function pageHostsOf(page: ScoutPage): string[] {
  const hosts = [new URL(page.url).hostname];
  if (page.finalUrl) hosts.push(new URL(page.finalUrl).hostname);
  return hosts;
}

type Verdict = { keep: CheckedCandidate } | { drop: "person" | "other" };

function checkOne(raw: RawSuggestion, pages: Map<number, ScoutPage>): Verdict {
  const page = pages.get(raw.page);
  const name = raw.name.trim().replace(/\s+/g, " ");
  const quote = raw.quote.trim();
  if (!page?.text) return { drop: "other" };
  if (!quoteOnLine(quote, page.text)) return { drop: "other" };
  if (name.length < NAME_MIN || name.length > NAME_MAX || !/\p{L}/u.test(name) || !cleanLine(name, [])) return { drop: "other" };
  const key = nameKey(name);
  if (words(key).every((w) => FILLER.has(w))) return { drop: "other" };
  if (!quoteNames(quote, name)) return { drop: "other" };
  const pageHosts = pageHostsOf(page);
  if (!cleanQuote(quote, pageHosts) || /\[(?:email|phone)\]/i.test(quote)) return { drop: "other" };

  // Never a person: a person-shaped name needs a link to its own site, and the quote may name no
  // one else. Only a corroborated name's own words are exempt in the quote; never the reply's other
  // names.
  const site = siteFor(name, page.linkHosts, pageHosts);
  const corroborated = !hasTitle(name) && site !== null;
  if (personLike(name) && !corroborated) return { drop: "person" };
  if (namesPerson(quote, corroborated ? name : "")) return { drop: "person" };

  return {
    keep: { page: page.position, name, nameKey: key, website: site, domainKey: domainKey(site), lane: page.lane, quote, flagged: page.flagged },
  };
}

// Every check above, then repeats in the reply dropped (by name key, then by site; first wins),
// and at most SCOUT_KEPT_MAX kept.
export function checkCandidates(raw: RawSuggestion[], pages: Map<number, ScoutPage>): { kept: CheckedCandidate[]; counts: CheckCounts } {
  const counts: CheckCounts = { found: raw.length, maybePerson: 0, dropped: 0 };
  const kept: CheckedCandidate[] = [];
  const names = new Set<string>();
  const sites = new Set<string>();
  for (const suggestion of raw) {
    const verdict = checkOne(suggestion, pages);
    if ("drop" in verdict) {
      if (verdict.drop === "person") counts.maybePerson++;
      else counts.dropped++;
      continue;
    }
    const { keep } = verdict;
    if (names.has(keep.nameKey) || (keep.domainKey && sites.has(keep.domainKey)) || kept.length >= SCOUT_KEPT_MAX) {
      counts.dropped++;
      continue;
    }
    names.add(keep.nameKey);
    if (keep.domainKey) sites.add(keep.domainKey);
    kept.push(keep);
  }
  return { kept, counts };
}
