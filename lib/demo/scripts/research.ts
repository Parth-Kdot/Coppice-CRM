import { DOOR_LABELS, type Door } from "@/lib/research/doors";
import type { FetchDeps, TransportResponse } from "@/lib/research/fetch";
import type { Passage } from "@/lib/research/checks";
import type { FlagKind, Topic } from "@/lib/research/sections";
import type { z } from "zod";
import type { BriefOut, Passages } from "@/lib/research/brief-prompt";

// The try-it workspace's research briefs (RESEARCH_READ, RESEARCH_BRIEF) and Prospect Scout
// (SCOUT_READ). The demo never reaches the web: every approved page "fetched" there is a made-up
// sample page served by demoFetchDeps below, through the same fetcher, reader and masking as a real
// page, and the scripted replies read those pages the way a model would. Everything a reply says is
// quoted from the page it cites, and the brief's and Scout's own checks run on it as usual.

// A public address for the fetcher's checks. Nothing ever connects to it: the transport below
// answers every request itself.
const SAMPLE_ADDRESS = "93.184.215.14";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const reply = (status: number, body: string, contentType = "text/html; charset=utf-8"): TransportResponse => ({
  status,
  headers: { "content-type": contentType },
  body: (async function* () {
    yield new TextEncoder().encode(body);
  })(),
  close: () => {},
});

// Answers every page with `page(url)` and every robots.txt with "not found" (which allows all).
function sampleDeps(page: (url: URL) => string): FetchDeps {
  return {
    lookup: async () => [{ address: SAMPLE_ADDRESS, family: 4 }],
    transport: async (request) => (request.url.pathname === "/robots.txt" ? reply(404, "") : reply(200, page(request.url))),
  };
}

const NOTICE = "Sample page: in the Coppice demo workspace, research reads made-up pages like this one instead of the web.";

// ----- Research briefs -----

// A company's made-up community page: a giving portal with a deadline, university relations,
// campus recruiting, an employee resource group, one rule and one plain fact.
export function briefSamplePage(company: string): string {
  const c = escape(company.trim() || "The company");
  const lines = [
    `${c} supports student engineering and design teams through its community giving program.`,
    `Student organizations can request sponsorship through the ${c} giving portal.`,
    "Requests for the spring cycle close on March 15.",
    "The university relations team partners with engineering schools on design challenges and campus career fairs.",
    "Our campus recruiting team visits partner universities each fall to meet students for internships.",
    `Volunteers from the ${c} women in engineering resource group mentor student build teams.`,
    "We do not fund individual travel or personal expenses.",
    `${c} opened a new test lab this year for its next product line.`,
  ];
  return `<!doctype html><html><head><title>${c} in the community</title></head><body><p><em>${escape(NOTICE)}</em></p><h1>${c} in the community</h1>${lines
    .map((l) => `<p>${l}</p>`)
    .join("")}</body></html>`;
}

export const demoBriefDeps = (company: string): FetchDeps => sampleDeps(() => briefSamplePage(company));

const sentencesOf = (text: string) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    // Whole sentences only: a heading or a title is no passage.
    .filter((s) => s.length >= 20 && /[.!?]$/.test(s) && !s.startsWith("Sample page"));

const DOOR_WORDS: [Door, RegExp][] = [
  ["GIVING", /giving portal|donation|grant/i],
  ["SPONSORSHIP", /sponsorship request|request sponsorship/i],
  ["UNIVERSITY_RELATIONS", /university relations/i],
  ["CAMPUS_RECRUITING", /campus recruiting|recruit|career fair/i],
  ["ERG", /resource group|employee network/i],
  ["LOCAL_SITE", /local office|local site|our plant|our site in/i],
];
const FLAG_WORDS: [FlagKind, RegExp][] = [
  ["NO_STUDENT_GROUPS", /do not (?:fund|sponsor|support) student/i],
  ["PAUSED", /paused|on hold|not accepting/i],
  ["TIMING", /\bclose[sd]? on\b|deadline|application window|due by/i],
  ["ELIGIBILITY", /do not fund|not eligible|only (?:accept|fund)|must be/i],
];
const CAMPUS = /\b(?:universit(?:y|ies)|colleges?|campus(?:es)?|alumni|students?|schools?)\b/i;

// What a sentence is about, the way the reading call's rules sort it.
function topicOf(sentence: string, company: string): { topic: Topic; door?: Door } | null {
  if (FLAG_WORDS.some(([, w]) => w.test(sentence))) return { topic: "RED_FLAG" };
  const door = DOOR_WORDS.find(([, w]) => w.test(sentence))?.[0];
  if (door) return { topic: "DOOR", door };
  if (CAMPUS.test(sentence)) return { topic: "CAMPUS_TIE" };
  if (company && sentence.toLowerCase().includes(company.toLowerCase())) return { topic: "HOOK" };
  return null;
}

// RESEARCH_READ: every useful sentence of every page, quoted exactly, with its topic.
export function scriptedPassages(pages: readonly { position: number; text: string | null }[], company: string): z.input<typeof Passages> {
  const passages: z.input<typeof Passages>["passages"] = [];
  for (const page of pages) {
    for (const quote of sentencesOf(page.text ?? "")) {
      const about = topicOf(quote, company);
      if (about) passages.push({ page: page.position, quote, ...about });
    }
  }
  return { passages: passages.slice(0, 40) };
}

// How an officer would use each kind of door, in words that state no fact of their own.
const DOOR_USE: Record<Door, string> = {
  CAMPUS_RECRUITING: "Reach the recruiting team when you want to meet the company on campus.",
  UNIVERSITY_RELATIONS: "Ask the university relations team about partnering on a design challenge or event.",
  GIVING: "Send a sponsorship request through the giving portal the page describes.",
  SPONSORSHIP: "Send a sponsorship request the way the page describes.",
  ERG: "Invite the resource group's volunteers to mentor or visit the team.",
  LOCAL_SITE: "Contact the local site the page names about supporting a nearby team.",
  OTHER: "Use this channel the way the page describes.",
};
const FLAG_TITLE: Record<FlagKind, string> = {
  NO_STUDENT_GROUPS: "The page says it doesn't fund student groups",
  ELIGIBILITY: "The page sets a limit on what it funds",
  TIMING: "The page states when requests close",
  PAUSED: "The page says the program is paused",
  OTHER: "The page states a condition to check",
};
// "March 15", "April 1, 2027": a date as the quote writes it.
const DATE = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,\s*\d{4})?/;

// RESEARCH_BRIEF: one item per door passage, campus ties, red flags, a hook, and an ask when the
// workspace has verified tiers. A door's deadline is the date a red flag on the same page states.
export function scriptedBrief(passages: readonly Passage[], company: string, tiers: number): z.input<typeof BriefOut> {
  const name = company.trim();
  const numbered = passages.map((p, i) => ({ ...p, n: i + 1 }));
  const flags = numbered.filter((p) => p.topic === "RED_FLAG");
  const doors = numbered.filter((p) => p.topic === "DOOR" && p.door);
  const deadlineOn = (page: number) => flags.find((f) => f.page === page && DATE.test(f.quote))?.quote;
  const items = doors.map((p) => {
    const door = p.door as Door;
    const dated = DATE.exec(p.quote)?.[0] ?? null;
    const later = deadlineOn(p.page);
    return {
      door,
      title: `${name} ${DOOR_LABELS[door].toLowerCase()}`.trim(),
      detail: later && (door === "GIVING" || door === "SPONSORSHIP") ? `${DOOR_USE[door]} Check the dates on the page before you apply.` : DOOR_USE[door],
      deadline: dated,
      passage: p.n,
      quote: p.quote,
    };
  });
  const ties = numbered.filter((p) => p.topic === "CAMPUS_TIE").map((p) => ({ title: "Student program", detail: p.quote, passage: p.n, quote: p.quote }));
  const hook = numbered.find((p) => p.topic === "HOOK");
  const askFrom = doors.find((p) => p.door === "GIVING" || p.door === "SPONSORSHIP");
  return {
    items,
    ties,
    flags: flags.map((p) => ({ kind: FLAG_WORDS.find(([, w]) => w.test(p.quote))?.[0] ?? "OTHER", title: FLAG_TITLE[FLAG_WORDS.find(([, w]) => w.test(p.quote))?.[0] ?? "OTHER"], passage: p.n, quote: p.quote })),
    hook: hook ? { line: hook.quote, passage: hook.n, quote: hook.quote } : null,
    ask:
      tiers > 0 && askFrom
        ? { tier: 1, reason: "The page invites student organizations to request sponsorship, so an entry tier is an easy first ask.", passage: askFrom.n, quote: askFrom.quote }
        : null,
  };
}

// ----- Prospect Scout -----

// Made-up sponsor walls, one per page position, each linking to the companies' own sites. Each name
// is a made-up word and an ordinary one, so it never reads as a person's name.
const SPONSOR_WALLS: string[][] = [
  ["Bluegate Labs", "Northwind Manufacturing", "Copperleaf Technologies", "Ridgeline Engineering", "Tallgrass Solutions", "Brightwater Analytics"],
  ["Sparkpoint Systems", "Ironbark Design Studio", "Kestrelfield Software", "Quarrystone Industries", "Lumenford Energy", "Halcyon Robotics"],
  ["Verdance Foods", "Stormcrest Logistics", "Pinecastle Engineering", "Amberline Electric", "Westmoor Composites", "Clearpath Analytics"],
];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");

export function scoutSamplePage(position: number): string {
  const wall = SPONSOR_WALLS[(position - 1) % SPONSOR_WALLS.length];
  return `<!doctype html><html><head><title>Our sponsors</title></head><body><p><em>${escape(NOTICE)}</em></p><h1>Thank you to our sponsors</h1><ul>${wall
    .map((name) => `<li><a href="https://${slug(name)}.example.com/">${escape(name)}</a></li>`)
    .join("")}</ul></body></html>`;
}

// Scout reads several pages; each gets its own wall, by the order the pages were chosen in.
export function demoScoutDeps(urls: readonly string[]): FetchDeps {
  return sampleDeps((url) => scoutSamplePage(Math.max(1, urls.findIndex((u) => new URL(u).href === url.href) + 1)));
}

// SCOUT_READ: every line of a page that is a name on its own (a list entry), quoted whole.
export function scriptedScout(pages: readonly { position: number; text: string | null }[]): { companies: { page: number; name: string; quote: string }[] } {
  const companies = pages.flatMap((page) =>
    (page.text ?? "")
      .split("\n")
      .map((line) => line.replace(/^[\s*•-]+/, "").trim())
      .filter((line) => line.length >= 3 && line.length <= 60 && !/[.!?:]$/.test(line) && /^\p{Lu}/u.test(line) && !/^(?:thank|our |sample)/i.test(line))
      .map((line) => ({ page: page.position, name: line, quote: line })),
  );
  return { companies: companies.slice(0, 60) };
}
