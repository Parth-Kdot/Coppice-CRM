import { describe, expect, it, test } from "vitest";
import { htmlToText, pageLinkHosts } from "@/lib/research/html";
import { maskPage } from "@/lib/research/scan";
import { checkCandidates, quoteNames, quoteOnLine, SCOUT_KEPT_MAX, siteFor, type RawSuggestion, type ScoutPage } from "@/lib/research/scout-checks";
import { EXPECTED_KEPT, EXPECTED_MAYBE_PERSON, FAIR_HTML, FAIR_URL, LOGO_NAMES, LOGO_WALL_HTML, LOGO_WALL_URL, RECORDED_REPLY } from "./helpers/scout";

// Prospect Scout's checks on the model's reply (lib/research/scout-checks.ts). Pure: no database,
// no network. Every suggestion that fails a check is dropped, never repaired.

const PAGE_URL = "https://hackriverbend.example/sponsors";

function page(text: string, extra: Partial<ScoutPage> = {}): Map<number, ScoutPage> {
  return new Map([[1, { position: 1, url: PAGE_URL, finalUrl: PAGE_URL, text, lane: "PEER_SPONSORS", flagged: false, linkHosts: [], ...extra }]]);
}
const s = (name: string, quote: string, pageNumber = 1): RawSuggestion => ({ page: pageNumber, name, quote });
const keptNames = (raw: RawSuggestion[], pages: Map<number, ScoutPage>) => checkCandidates(raw, pages).kept.map((c) => c.name);

const TEXT = [
  "Our Sponsors",
  "Gold Sponsors",
  "Acme",
  "Thanks to Caterpillar for supporting the hackathon every year.",
  "Acmes and Deeres",
  "3M",
  "Kroger stores near campus host our spring drive.",
  "Visit caterpillar.com or evilsite.example to apply.",
  "Write to [email] or call [phone] about Cummins.",
].join("\n");

describe("the quote is on one line of its page", () => {
  it("drops a quote that isn't on the cited page, or cites a page that doesn't exist", () => {
    expect(keptNames([s("Caterpillar", "Caterpillar has always supported us loudly."), s("Caterpillar", "Thanks to Caterpillar for supporting the hackathon every year.", 2)], page(TEXT))).toEqual([]);
  });

  it("drops a quote that spans two page lines, or holds a line break", () => {
    expect(quoteOnLine("Gold Sponsors Acme", TEXT)).toBe(false);
    expect(quoteOnLine("Gold Sponsors\nAcme", TEXT)).toBe(false);
  });

  it("keeps a quote of 12 or more characters inside one line", () => {
    expect(keptNames([s("Caterpillar", "Thanks to Caterpillar for supporting")], page(TEXT))).toEqual(["Caterpillar"]);
  });

  it("keeps a short quote only when it is a whole line", () => {
    expect(keptNames([s("Acme", "Acme")], page(TEXT))).toEqual(["Acme"]);
    expect(quoteOnLine("Kroger", TEXT)).toBe(false);
    expect(keptNames([s("Kroger", "Kroger")], page(TEXT))).toEqual([]);
  });

  it("drops a name its quote doesn't hold as whole words, or without its digits", () => {
    expect(quoteNames("Acmes and Deeres", "Acme")).toBe(false);
    expect(keptNames([s("Acme", "Acmes and Deeres")], page(TEXT))).toEqual([]);
    expect(quoteNames("3M", "3M")).toBe(true);
    expect(quoteNames("M is for marketing", "3M")).toBe(false);
    expect(keptNames([s("3M", "3M")], page(TEXT))).toEqual(["3M"]);
  });
});

describe("no sites, contacts or people", () => {
  it("drops a name with a site, an email or a phone in it", () => {
    const text = "Acme.com\nacme@acme.com\nAcme 765-555-0142\nAcme";
    expect(keptNames([s("Acme.com", "Acme.com"), s("acme@acme.com", "acme@acme.com"), s("Acme 765-555-0142", "Acme 765-555-0142")], page(text))).toEqual([]);
  });

  it("drops a quote with a masked [email] or [phone], or naming an unrelated site", () => {
    expect(keptNames([s("Cummins", "Write to [email] or call [phone] about Cummins.")], page(TEXT))).toEqual([]);
    expect(keptNames([s("Caterpillar", "Visit caterpillar.com or evilsite.example to apply.")], page(TEXT))).toEqual([]);
  });

  it("drops a person the model listed as a company: two ordinary capitalized words, or a title", () => {
    const text = "Thanks to Jane Doe for her support\nDr. Patel";
    const { kept, counts } = checkCandidates([s("Jane Doe", "Thanks to Jane Doe for her support"), s("Dr. Patel", "Dr. Patel")], page(text));
    expect(kept).toEqual([]);
    expect(counts).toEqual({ found: 2, maybePerson: 2, dropped: 0 });
  });

  it("keeps a two-word company only when the page links to its own site, and counts it as maybe a person otherwise", () => {
    const text = "Morgan Stanley";
    expect(keptNames([s("Morgan Stanley", "Morgan Stanley")], page(text, { linkHosts: ["www.morganstanley.com"] }))).toEqual(["Morgan Stanley"]);
    const without = checkCandidates([s("Morgan Stanley", "Morgan Stanley")], page(text));
    expect(without.kept).toEqual([]);
    expect(without.counts.maybePerson).toBe(1);
  });

  it("keeps a title dropped even with a matching link", () => {
    expect(keptNames([s("Dr. Patel", "Dr. Patel")], page("Dr. Patel", { linkHosts: ["patel.com", "drpatel.com"] }))).toEqual([]);
  });

  it("drops a quote that names a different person next to a kept company", () => {
    const text = "Caterpillar, thanks to Jane Doe";
    const { kept, counts } = checkCandidates([s("Caterpillar", "Caterpillar, thanks to Jane Doe")], page(text, { linkHosts: ["caterpillar.com"] }));
    expect(kept).toEqual([]);
    expect(counts.maybePerson).toBe(1);
  });

  it("exempts the candidate's own words in the quote only once the name is corroborated", () => {
    const text = "Proud partner: Steel Dynamics";
    expect(keptNames([s("Steel Dynamics", "Proud partner: Steel Dynamics")], page(text, { linkHosts: ["steeldynamics.com"] }))).toEqual(["Steel Dynamics"]);
    expect(keptNames([s("Steel Dynamics", "Proud partner: Steel Dynamics")], page(text))).toEqual([]);
  });
});

describe("headings, repeats and websites", () => {
  test.for(["Gold", "Gold Sponsors", "Our Partners", "Platinum Tier", "Community Partners", "Become a sponsor", "Thank you"])("drops %s, made only of heading words", (name) => {
    expect(keptNames([s(name, name)], page(name))).toEqual([]);
  });

  it("drops repeats in one reply by name key, first wins", () => {
    const text = "Acme, Inc.\nACME";
    const { kept, counts } = checkCandidates([s("Acme, Inc.", "Acme, Inc."), s("ACME", "ACME")], page(text));
    expect(kept.map((c) => c.name)).toEqual(["Acme, Inc."]);
    expect(counts.dropped).toBe(1);
  });

  it("takes the website from a link host named after the company, never the page's own site or a refused site", () => {
    const pageHosts = [new URL(PAGE_URL).hostname];
    expect(siteFor("Acme", ["careers.acme.com"], pageHosts)).toBe("acme.com");
    expect(siteFor("Acme", ["acme.co.uk"], pageHosts)).toBe("acme.co.uk");
    expect(siteFor("Duke Energy", ["www.duke-energy.com"], pageHosts)).toBe("duke-energy.com");
    expect(siteFor("Hackriverbend", ["hackriverbend.example"], pageHosts)).toBeNull();
    expect(siteFor("Linkedin", ["www.linkedin.com"], pageHosts)).toBeNull();
    expect(siteFor("Spokeo", ["spokeo.com"], pageHosts)).toBeNull();
    const [kept] = checkCandidates([s("Acme", "Acme")], page("Acme", { linkHosts: ["careers.acme.com"] })).kept;
    expect(kept).toMatchObject({ website: "acme.com", domainKey: "acme.com", lane: "PEER_SPONSORS", page: 1 });
  });

  it("holds the cap of 50", () => {
    const names = Array.from({ length: 60 }, (_, i) => `Company${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    const { kept, counts } = checkCandidates(names.map((n) => s(n, n)), page(names.join("\n")));
    expect(kept).toHaveLength(SCOUT_KEPT_MAX);
    expect(counts.dropped).toBe(10);
  });
});

describe("the recorded logo wall and fair list", () => {
  const read = (html: string) => maskPage(htmlToText(html, { imageAlt: true }));

  it("a 12-logo wall, each img in its own div with alt text, yields exactly its 12 companies", () => {
    const text = read(LOGO_WALL_HTML);
    const pages = page(text, { url: LOGO_WALL_URL, finalUrl: LOGO_WALL_URL, linkHosts: pageLinkHosts(LOGO_WALL_HTML) });
    const raw = LOGO_NAMES.map((name) => s(name, name));
    expect(keptNames(raw, pages)).toEqual([...LOGO_NAMES]);
  });

  it("the recorded reply over both pages keeps the expected names and counts the people", () => {
    const pages = new Map<number, ScoutPage>([
      [1, { position: 1, url: LOGO_WALL_URL, finalUrl: LOGO_WALL_URL, text: read(LOGO_WALL_HTML), lane: "PEER_SPONSORS", flagged: false, linkHosts: pageLinkHosts(LOGO_WALL_HTML) }],
      [2, { position: 2, url: FAIR_URL, finalUrl: FAIR_URL, text: read(FAIR_HTML), lane: "CAMPUS_RECRUITERS", flagged: false, linkHosts: pageLinkHosts(FAIR_HTML) }],
    ]);
    const { kept, counts } = checkCandidates(RECORDED_REPLY.companies, pages);
    expect(kept.map((c) => c.name)).toEqual(EXPECTED_KEPT);
    expect(counts).toEqual({ found: RECORDED_REPLY.companies.length, maybePerson: EXPECTED_MAYBE_PERSON.length, dropped: 1 });
    expect(kept.find((c) => c.name === "Roche")).toMatchObject({ lane: "CAMPUS_RECRUITERS", website: null, page: 2 });
    expect(kept.find((c) => c.name === "Cummins")).toMatchObject({ website: "cummins.com" });
  });
});
