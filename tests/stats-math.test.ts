import { describe, expect, it, test } from "vitest";
import { DAY_MS } from "@/lib/dates";
import { readFileSync } from "node:fs";
import {
  activeVerdict,
  agreesWithStanding,
  authorshipChanceText,
  chanceAbove,
  formatChance,
  formatCount,
  formatPct,
  formatRange,
  isMature,
  leadingPair,
  MIN_SENDS,
  NO_INDUSTRY,
  pairText,
  posterior,
  rate,
  scorecard,
  topParts,
  touchNumbers,
  touchOf,
  verdict,
  vsOthersText,
  wilson,
  type OutreachRow,
  type Part,
  type Rated,
  type TemplateLine,
} from "@/lib/stats-math";

// The Scorecard's arithmetic on its own: no database, no AI. Expected values were worked out by hand
// (Wilson: centre = (p + z²/2n) / (1 + z²/n), half-width = z·√(p(1-p)/n + z²/4n²) / (1 + z²/n), z = 1.96).

const NOW = new Date("2026-11-05T12:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

describe("wilson", () => {
  test.each([
    // replies, sends, low, high
    [0, 10, 0, 0.2775],
    [10, 10, 0.7225, 1],
    [5, 10, 0.2366, 0.7634],
    [1, 20, 0.0089, 0.2361],
    [15, 25, 0.4074, 0.766],
    [2, 25, 0.0222, 0.2497],
    [1, 1, 0.20655, 1],
    [0, 1, 0, 0.79345],
  ])("%i replies of %i sends: %f to %f", (replies, sends, low, high) => {
    const interval = wilson(replies, sends);
    expect(interval?.low).toBeCloseTo(low, 4);
    expect(interval?.high).toBeCloseTo(high, 4);
  });

  test.each([0, -3, Number.NaN])("no interval for %f sends", (sends) => {
    expect(wilson(0, sends)).toBeNull();
  });

  it("keeps a bad count inside 0 to all sends", () => {
    expect(wilson(12, 10)).toEqual(wilson(10, 10));
    expect(wilson(-1, 10)).toEqual(wilson(0, 10));
  });

  it("narrows as the sample grows, around the same rate", () => {
    const small = wilson(3, 10) as { low: number; high: number };
    const big = wilson(300, 1000) as { low: number; high: number };
    expect(big.high - big.low).toBeLessThan(small.high - small.low);
    expect(big.low).toBeLessThan(0.3);
    expect(big.high).toBeGreaterThan(0.3);
  });
});

describe("the 14-day maturity rule", () => {
  test.each([
    ["sent 30 days ago", ago(30), true],
    ["sent exactly 14 days ago", ago(14), true],
    ["a millisecond short of 14 days", new Date(ago(14).getTime() + 1), false],
    ["sent today", ago(0), false],
    ["dated in the future", ago(-2), false],
  ])("%s: counts is %s", (_label, sentAt, mature) => {
    expect(isMature(sentAt, NOW)).toBe(mature);
  });
});

describe("touch numbers", () => {
  test.each([
    [1, "1"],
    [2, "2"],
    [3, "3+"],
    [9, "3+"],
  ] as const)("outreach number %i is touch %s", (n, touch) => {
    expect(touchOf(n)).toBe(touch);
  });

  it("numbers each company's outreach in time order, whatever order the rows come in", () => {
    const row = (id: string, companyId: string, days: number): OutreachRow => ({
      id,
      companyId,
      templateId: null,
      channel: "EMAIL",
      sentAt: ago(days),
      gotReply: false,
      aiDrafted: false,
      industry: null,
    });
    const touches = touchNumbers([row("c", "acme", 1), row("a", "acme", 30), row("x", "globex", 5), row("b", "acme", 10), row("d", "acme", 1)]);
    expect(Object.fromEntries(touches)).toEqual({ a: 1, b: 2, c: 3, d: 4, x: 1 });
  });
});

describe("the minimum sample rule", () => {
  test.each([
    ["nothing sent", { sent: 0, counted: 0, replies: 0 }, "none", null],
    ["all still maturing", { sent: 30, counted: 0, replies: 0 }, "too_few", null],
    ["one short of the minimum", { sent: 19, counted: 19, replies: 19 }, "too_few", 1],
    ["exactly the minimum, no replies", { sent: 20, counted: 20, replies: 0 }, "rated", 0],
    ["every send replied", { sent: 24, counted: 20, replies: 20 }, "rated", 1],
  ] as const)("%s: %s", (_label, t, status, r) => {
    const rated = rate(t);
    expect(rated.status).toBe(status);
    expect(rated.rate).toBe(r);
    expect(rated.maturing).toBe(t.sent - t.counted);
    expect(rated.interval === null).toBe(t.counted === 0);
  });

  it("uses MIN_SENDS, 20, unless told otherwise", () => {
    expect(MIN_SENDS).toBe(20);
    expect(rate({ sent: 5, counted: 5, replies: 1 }, 5).status).toBe("rated");
  });
});

describe("best and worst", () => {
  // A rated stat with this many replies out of `n` counted sends.
  const s = (replies: number, n: number, min = MIN_SENDS): Rated => rate({ sent: n, counted: n, replies }, min);

  test.each([
    ["no templates", [], null, null],
    ["one rated template", [["a", s(15, 25)]], null, null],
    ["two whose ranges overlap", [["a", s(12, 25)], ["b", s(8, 25)]], null, null],
    ["two clearly apart", [["a", s(15, 25)], ["b", s(2, 25)]], "a", "b"],
    ["one clearly ahead of two that overlap", [["a", s(20, 25)], ["b", s(5, 25)], ["c", s(3, 25)]], "a", null],
    ["one clearly behind two that overlap", [["a", s(20, 25)], ["b", s(18, 25)], ["c", s(1, 25)]], null, "c"],
    ["a far better template with too few sends is not ranked", [["a", s(10, 10)], ["b", s(8, 25)], ["c", s(7, 25)]], null, null],
    ["every template replied to every time", [["a", s(25, 25)], ["b", s(30, 30)]], null, null],
  ] as const)("%s", (_label, items, best, worst) => {
    const result = verdict(items.map(([key, stat]) => ({ key, stat })));
    expect(result.best).toBe(best);
    expect(result.worst).toBe(worst);
  });

  it("calls nothing when one range ends exactly where the other starts", () => {
    const a: Rated = { ...s(10, 20), interval: { low: 0.5, high: 0.8 } };
    const b: Rated = { ...s(2, 20), interval: { low: 0.1, high: 0.5 } };
    expect(verdict([{ key: "a", stat: a }, { key: "b", stat: b }])).toEqual({ best: null, worst: null, rated: 2 });
  });
});

describe("scorecard", () => {
  // A small hand-made workspace with a minimum sample of 4, so every rule shows with few rows.
  // t1 "Alumni": 6 counted (5 replies) + 1 maturing. t2 "Cold" (archived): 5 counted, 0 replies.
  // t3 "Fair": 2 counted. t4 "Unused": nothing. No template: 2 counted (1 reply, AI-drafted) and
  // 1 LinkedIn message.
  let n = 0;
  const row = (companyId: string, templateId: string | null, days: number, extra: Partial<OutreachRow> = {}): OutreachRow => ({
    id: `o${String(n++).padStart(2, "0")}`,
    companyId,
    templateId,
    channel: "EMAIL",
    sentAt: ago(days),
    gotReply: false,
    aiDrafted: false,
    industry: companyId.startsWith("tech") ? "Tech" : companyId.startsWith("energy") ? "Energy" : null,
    ...extra,
  });
  const replied = { gotReply: true };
  const rows: OutreachRow[] = [
    // Cold went out first, to tech-1..3 and energy-1..2: no replies.
    row("tech-1", "t2", 60),
    row("tech-2", "t2", 60),
    row("tech-3", "t2", 60),
    row("energy-1", "t2", 60),
    row("energy-2", "t2", 60),
    // Alumni followed up on all five (their 2nd touch) and reached a new one, energy-3.
    row("tech-1", "t1", 30, replied),
    row("tech-2", "t1", 30, replied),
    row("tech-3", "t1", 30),
    row("energy-1", "t1", 30, replied),
    row("energy-2", "t1", 30, replied),
    row("energy-3", "t1", 30, replied),
    // Still maturing: 3 days old, replied already, but not counted yet.
    row("other-1", "t1", 3, replied),
    row("other-2", "t3", 20, replied),
    row("other-3", "t3", 20),
    // No template: an AI draft that got a reply, a hand-written email, and a LinkedIn message (3rd touch for tech-1).
    row("other-4", null, 20, { gotReply: true, aiDrafted: true }),
    row("other-5", null, 20),
    row("tech-1", null, 15, { channel: "LINKEDIN" }),
  ];
  const templates = [
    { id: "t1", name: "Alumni", archived: false },
    { id: "t2", name: "Cold", archived: true },
    { id: "t3", name: "Fair", archived: false },
    { id: "t4", name: "Unused", archived: false },
  ];
  const input = { now: NOW, rows, templates, repliedCompanyIds: ["tech-1", "other-3", "lonely", "other-3"] };

  it("tallies each template, ranks only the rated ones and keeps archived templates", () => {
    const card = scorecard(input, "none", 4);
    expect(card.templates.map((t) => [t.name, t.archived, t.stat.status, t.stat.sent, t.stat.counted, t.stat.replies])).toEqual([
      // Rated first, highest rate first; then the rest by name.
      ["Alumni", false, "rated", 7, 6, 5],
      ["Cold", true, "rated", 5, 5, 0],
      ["Fair", false, "too_few", 2, 2, 1],
      ["Unused", false, "none", 0, 0, 0],
    ]);
    expect(card.templates[0].stat.rate).toBeCloseTo(5 / 6, 6);
    // Alumni 5/6: 0.4365 to 0.9699. Cold 0/5: 0 to 0.4345. Apart, so both are called.
    expect(card.templates[0].stat.interval?.low).toBeCloseTo(0.4365, 4);
    expect(card.templates[1].stat.interval?.high).toBeCloseTo(0.4345, 4);
    expect(card.verdict).toEqual({ best: "t1", worst: "t2", rated: 2 });
    expect(card.noTemplate).toMatchObject({ key: "none", name: "No template", stat: { sent: 3, counted: 3, replies: 1, status: "too_few" } });
    // Alumni is the only rated template in use (Cold is retired, Fair has too few), and AI-drafted
    // has too few: there is nothing to state a chance against.
    expect(card.chances).toEqual({ vsOthers: {}, pair: null, authorship: null });
  });

  it("splits by industry, with a No industry group last", () => {
    const card = scorecard(input, "industry", 4);
    const alumni = card.templates.find((t) => t.key === "t1");
    expect(alumni?.parts.map((p) => [p.label, p.stat.sent, p.stat.counted, p.stat.replies])).toEqual([
      ["Energy", 3, 3, 3],
      ["Tech", 3, 3, 2],
      [NO_INDUSTRY, 1, 0, 0],
    ]);
  });

  it("splits by touch: every template shows all three touches, in order", () => {
    const card = scorecard(input, "touch", 4);
    const parts = (key: string) => card.templates.find((t) => t.key === key)?.parts.map((p) => [p.label, p.stat.counted, p.stat.replies]);
    expect(parts("t1")).toEqual([
      ["1st touch", 1, 1],
      ["2nd touch", 5, 4],
      ["3rd touch or later", 0, 0],
    ]);
    expect(parts("t2")).toEqual([
      ["1st touch", 5, 0],
      ["2nd touch", 0, 0],
      ["3rd touch or later", 0, 0],
    ]);
    expect(card.byTouch.map((p) => [p.label, p.stat.sent, p.stat.counted, p.stat.replies])).toEqual([
      ["1st touch", 11, 10, 3],
      ["2nd touch", 5, 5, 4],
      ["3rd touch or later", 1, 1, 0],
    ]);
  });

  it("says at which touch each template was mostly sent, so a follow-up isn't read as a first email", () => {
    const card = scorecard(input, "none", 4);
    // Alumni mostly followed Cold up (5 of its sends were a 2nd touch); Cold went out first.
    expect(card.mainTouch.t1).toBe("2");
    expect(card.mainTouch.t2).toBe("1");
    // A template with no sends has no touch, and "No template" is never given one.
    expect(card.mainTouch.t4).toBeUndefined();
    expect(card.mainTouch).not.toHaveProperty("none");
  });

  it("compares AI-drafted and hand-written emails only, and calls nothing on thin data", () => {
    const card = scorecard(input, "none", 4);
    expect(card.authorship.ai).toMatchObject({ sent: 1, counted: 1, replies: 1, status: "too_few" });
    // Every email that wasn't drafted: 15 sent, 14 counted (one maturing), 6 replies (5 Alumni, 1 Fair).
    // The LinkedIn message is left out.
    expect(card.authorship.hand).toMatchObject({ sent: 15, counted: 14, replies: 6, status: "rated" });
    expect(card.authorship.lead).toBeNull();
  });

  it("counts the gaps: no template, replied companies with nothing marked, and sends still maturing", () => {
    // tech-1 has marked replies; other-3 and lonely don't (other-3 is listed twice but counts once).
    expect(scorecard(input).gaps).toEqual({ noTemplate: 3, repliedUnmarked: 2, maturing: 1 });
  });

  it("handles an empty workspace", () => {
    const card = scorecard({ now: NOW, rows: [], templates: [], repliedCompanyIds: [] });
    expect(card.templates).toEqual([]);
    expect(card.verdict).toEqual({ best: null, worst: null, rated: 0 });
    expect(card.noTemplate.stat).toMatchObject({ sent: 0, status: "none", rate: null, interval: null });
    expect(card.gaps).toEqual({ noTemplate: 0, repliedUnmarked: 0, maturing: 0 });
  });
});

describe("formatting for the page", () => {
  test.each([
    [0, "0%"],
    [0.0034, "<1%"],
    [0.0099, "<1%"],
    [0.01, "1%"],
    [0.494, "49%"],
    [0.995, ">99%"],
    [1, "100%"],
  ])("a rate of %d reads %s", (x, text) => {
    expect(formatPct(x)).toBe(text);
  });

  it("never shows a thin rate as a certain 0% to 0%", () => {
    // 3 replies in 890 sends: about 0.1% to 1%.
    const i = wilson(3, 890) as { low: number; high: number };
    expect(formatRange(i)).toBe("<1% to <1%");
    expect(formatRange({ low: 0, high: 0.0043 })).toBe("0% to <1%");
  });

  it("puts thousands separators in counts", () => {
    expect(formatCount(4440)).toBe("4,440");
    expect(formatCount(12)).toBe("12");
  });
});

describe("best and worst among active templates", () => {
  const line = (key: string, replies: number, counted: number, archived = false): TemplateLine => ({
    key,
    name: key,
    archived,
    stat: rate({ sent: counted, counted, replies }),
    parts: [],
  });

  it("never names a retired template, and notes one that did better", () => {
    const templates = [line("Fall pitch", 490, 1000, true), line("Warm intro", 300, 1000), line("Cold pitch", 3, 1000)];
    // Across every template the retired one would be best.
    expect(verdict(templates.map((t) => ({ key: t.key, stat: t.stat }))).best).toBe("Fall pitch");
    expect(activeVerdict(templates)).toEqual({
      best: "Warm intro",
      worst: "Cold pitch",
      rated: 2,
      retiredBetter: { key: "Fall pitch", name: "Fall pitch", rate: 0.49 },
    });
  });

  it("notes nothing when the retired template did worse, or when no template in use is rated", () => {
    expect(activeVerdict([line("Old", 1, 100, true), line("A", 50, 100), line("B", 10, 100)]).retiredBetter).toBeNull();
    expect(activeVerdict([line("Old", 50, 100, true), line("New", 1, 5)])).toEqual({ best: null, worst: null, rated: 0, retiredBetter: null });
  });

  it("is part of the scorecard", () => {
    const card = scorecard({
      now: NOW,
      rows: [],
      templates: [{ id: "t1", name: "Only", archived: false }],
      repliedCompanyIds: [],
    });
    expect(card.activeVerdict).toEqual({ best: null, worst: null, rated: 0, retiredBetter: null });
  });
});

describe("the industries shown under a template", () => {
  const part = (label: string, replies: number, counted: number): Part => ({ label, stat: rate({ sent: counted, counted, replies }) });

  it("keeps the five with the most counted sends, ordered by rate; the rest stay one click away", () => {
    const parts = [part("A", 1, 10), part("B", 9, 100), part("C", 5, 90), part("D", 40, 80), part("E", 7, 70), part("F", 33, 60), part("G", 0, 0)];
    const { top, rest } = topParts(parts, 5);
    expect(top.map((p) => p.label)).toEqual(["F", "D", "E", "B", "C"]);
    expect(rest.map((p) => p.label)).toEqual(["A", "G"]);
  });
});

// ----- Chance figures -----
// Every expected value below was worked out as an exact fraction (written replies/counted, so 1/1 is
// one reply from one counted send), and the decimals from the same sum with whole-number arithmetic.

const counts = (replies: number, counted: number) => ({ replies, counted });

describe("Beta posteriors", () => {
  it("adds one reply and one miss to the counts", () => {
    expect(posterior(counts(0, 0))).toEqual({ alpha: 1, beta: 1 });
    expect(posterior(counts(12, 20))).toEqual({ alpha: 13, beta: 9 });
  });

  it("clamps counts that make no sense", () => {
    expect(posterior(counts(7, 5))).toEqual({ alpha: 6, beta: 1 });
    expect(posterior(counts(-3, 5))).toEqual({ alpha: 1, beta: 6 });
    expect(posterior(counts(2, -4))).toEqual({ alpha: 1, beta: 1 });
    expect(posterior(counts(Number.NaN, 5))).toEqual({ alpha: 1, beta: 6 });
    expect(posterior(counts(1, Number.NaN))).toEqual({ alpha: 1, beta: 1 });
    expect(posterior(counts(1.6, 4.2))).toEqual({ alpha: 3, beta: 3 });
  });
});

describe("the chance of a higher true reply rate", () => {
  test.each([
    [0, 0, 0, 0, 1 / 2],
    [1, 1, 0, 0, 2 / 3],
    [1, 1, 0, 1, 5 / 6],
    [2, 2, 0, 0, 3 / 4],
    [0, 1, 1, 1, 1 / 6],
    [5, 10, 5, 10, 1 / 2],
    [5, 6, 0, 5, 1709 / 1716],
    [5, 6, 2, 10, 219 / 221],
    [0, 5, 7, 11, 5 / 442],
    [6, 20, 4, 20, 59791 / 78884],
    [9, 20, 3, 20, 184057 / 188108],
    [12, 20, 4, 20, 4069108 / 4091349],
    [2, 4, 22, 61, 56293 / 76648],
    [22, 61, 2, 4, 20355 / 76648],
  ])("%d/%d against %d/%d is the exact fraction", (ra, ca, rb, cb, expected) => {
    expect(chanceAbove(counts(ra, ca), counts(rb, cb))).toBeCloseTo(expected, 10);
  });

  test.each([
    [15, 25, 9, 42, 0.9991559128],
    [2, 25, 22, 42, 0.0000803842],
    [300, 1000, 280, 1000, 0.837654296],
    [20, 20, 0, 20, 0.9999999999981],
  ])("%d/%d against %d/%d matches to 10 places", (ra, ca, rb, cb, expected) => {
    expect(chanceAbove(counts(ra, ca), counts(rb, cb))).toBeCloseTo(expected, 10);
  });

  it("reads exactly 1 when nothing could reverse it, and stays quick on big counts", () => {
    expect(chanceAbove(counts(60, 60), counts(0, 60))).toBe(1);
    const started = performance.now();
    expect(chanceAbove(counts(5000, 20000), counts(4900, 20000))).toBeCloseTo(0.8767, 4);
    expect(performance.now() - started).toBeLessThan(500);
  });

  const PAIRS: [number, number, number, number][] = [
    [0, 0, 0, 0],
    [1, 1, 0, 1],
    [5, 6, 2, 10],
    [9, 20, 3, 20],
    [2, 4, 22, 61],
    [15, 25, 9, 42],
    [300, 1000, 280, 1000],
    [4, 40, 30, 40],
  ];

  it("adds up to 1 both ways round, gives the same number every time, and stays between 0 and 1", () => {
    for (const [ra, ca, rb, cb] of PAIRS) {
      const a = counts(ra, ca);
      const b = counts(rb, cb);
      const ab = chanceAbove(a, b);
      expect(Math.abs(ab + chanceAbove(b, a) - 1)).toBeLessThan(1e-12);
      expect(chanceAbove(a, b)).toBe(ab);
      expect(ab).toBeGreaterThanOrEqual(0);
      expect(ab).toBeLessThanOrEqual(1);
    }
  });

  it("uses no randomness", () => {
    const source = readFileSync(new URL("../lib/stats-math.ts", import.meta.url), "utf8");
    expect(source).not.toContain("Math.random");
  });
});

describe("a chance never reads against a badge", () => {
  test.each([
    [0.4, "best", false],
    [0.6, "worst", false],
    [0.9, "best", true],
    [0.1, "worst", true],
    [0.5, "best", true],
    [0.5, "worst", true],
    [0.01, null, true],
    [0.99, null, true],
  ] as const)("%d with %s: %s", (chance, standing, expected) => {
    expect(agreesWithStanding(chance, standing)).toBe(expected);
  });
});

describe("chances in the scorecard", () => {
  let n = 0;
  // `count` sends of one template, 30 days old (so all counted), the first `replies` of them replied.
  const sends = (templateId: string | null, count: number, replies: number, aiDrafted = false): OutreachRow[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `c${String(n++).padStart(4, "0")}`,
      companyId: `co-${n}`,
      templateId,
      channel: "EMAIL" as const,
      sentAt: ago(30),
      gotReply: i < replies,
      aiDrafted,
      industry: null,
    }));

  // Three templates in use: A 12/20 (all AI-drafted emails), B 8/20 and C 4/20 (hand-written), and 500
  // counted no-template sends with no replies, which must change nothing.
  const three = scorecard(
    {
      now: NOW,
      rows: [...sends("A", 20, 12, true), ...sends("B", 20, 8), ...sends("C", 20, 4), ...sends(null, 500, 0, true)],
      templates: [
        { id: "A", name: "A", archived: false },
        { id: "B", name: "B", archived: false },
        { id: "C", name: "C", archived: false },
      ],
      repliedCompanyIds: [],
    },
    "none",
    20,
  );

  it("compares each template with the pooled other rated templates in use only", () => {
    expect(Object.keys(three.chances.vsOthers).sort()).toEqual(["A", "B", "C"]);
    // A 12/20 against B and C pooled (12/40), B 8/20 against 16/40, C 4/20 against 20/40.
    expect(three.chances.vsOthers.A).toBeCloseTo(0.9861386034, 10);
    expect(three.chances.vsOthers.B).toBeCloseTo(0.5093589357, 10);
    expect(three.chances.vsOthers.C).toBeCloseTo(0.0134450033, 10);
  });

  it("still names no best and no worst, since the ranges overlap", () => {
    // A 0.387 to 0.781 overlaps C 0.081 to 0.416.
    expect(three.activeVerdict).toMatchObject({ best: null, worst: null, rated: 3 });
  });

  it("gives the two leading templates and the authorship chance", () => {
    expect(three.chances.pair?.first).toBe("A");
    expect(three.chances.pair?.second).toBe("B");
    expect(three.chances.pair?.chance).toBeCloseTo(0.8916401999, 10);
    // AI-drafted emails here are template A's 12/20 and the 500 unreplied no-template emails, so the
    // AI side is 12/520 against hand-written 12/40.
    expect(three.authorship.ai).toMatchObject({ counted: 520, replies: 12 });
    expect(three.chances.authorship).toBeCloseTo(chanceAbove(counts(12, 520), counts(12, 40)), 12);
  });

  it("gives AI-drafted against hand-written as the brief's 12/20 against 12/40 when only templates are counted", () => {
    const card = scorecard(
      {
        now: NOW,
        rows: [...sends("A", 20, 12, true), ...sends("B", 20, 8), ...sends("C", 20, 4)],
        templates: [
          { id: "A", name: "A", archived: false },
          { id: "B", name: "B", archived: false },
          { id: "C", name: "C", archived: false },
        ],
        repliedCompanyIds: [],
      },
      "none",
      20,
    );
    expect(card.chances.authorship).toBeCloseTo(0.9861386034, 10);
  });

  it("never puts a chance against a Worst badge, whatever the no-template sends look like", () => {
    const card = scorecard(
      {
        now: NOW,
        rows: [...sends("A", 40, 4), ...sends("B", 40, 30), ...sends(null, 500, 0)],
        templates: [
          { id: "A", name: "A", archived: false },
          { id: "B", name: "B", archived: false },
        ],
        repliedCompanyIds: [],
      },
      "none",
      20,
    );
    expect(card.activeVerdict.worst).toBe("A");
    expect(card.activeVerdict.best).toBe("B");
    expect(card.chances.vsOthers.A).toBeCloseTo(6.597e-10, 12);
    expect(vsOthersText(card.chances.vsOthers.A)).toBe("<1% chance it gets more replies than your other templates");
    expect(vsOthersText(card.chances.vsOthers.B)).toBe(">99% chance it gets more replies than your other templates");
  });

  it("leaves retired and unrated templates out of every comparison", () => {
    const card = scorecard(
      {
        now: NOW,
        rows: [...sends("A", 20, 9), ...sends("B", 20, 3), ...sends("Old", 1000, 490), ...sends("Thin", 10, 10)],
        templates: [
          { id: "A", name: "A", archived: false },
          { id: "B", name: "B", archived: false },
          { id: "Old", name: "Old", archived: true },
          { id: "Thin", name: "Thin", archived: false },
        ],
        repliedCompanyIds: [],
      },
      "none",
      20,
    );
    expect(Object.keys(card.chances.vsOthers).sort()).toEqual(["A", "B"]);
    expect(card.chances.vsOthers.A).toBeCloseTo(184057 / 188108, 10);
    expect(card.chances.pair).toEqual({ first: "A", second: "B", chance: expect.closeTo(184057 / 188108, 10) });
  });
});

describe("the leading pair", () => {
  const line = (key: string, replies: number, counted: number, archived = false): TemplateLine => ({
    key,
    name: key,
    archived,
    stat: rate({ sent: counted, counted, replies }),
    parts: [],
  });

  it("takes the two highest rated templates in use, never a retired one", () => {
    const templates = [line("Fall", 490, 1000, true), line("A", 9, 20), line("B", 3, 20)];
    expect(activeVerdict(templates)).toMatchObject({ best: null, worst: null });
    const pair = leadingPair(templates);
    expect(pair).toMatchObject({ first: "A", second: "B" });
    expect(pair?.chance).toBeCloseTo(184057 / 188108, 10);
  });

  it("is null with one rated template in use", () => {
    expect(leadingPair([line("A", 9, 20), line("Thin", 3, 5), line("Old", 9, 20, true)])).toBeNull();
  });

  it("breaks a tie in rate by name", () => {
    expect(leadingPair([line("Zed", 5, 20), line("Amy", 5, 20), line("Low", 1, 20)])).toEqual({ first: "Amy", second: "Zed", chance: expect.closeTo(0.5, 12) });
  });
});

describe("chance wording", () => {
  test.each([
    [1, ">99% chance"],
    [0, "<1% chance"],
    [0.995, ">99% chance"],
    [0.5, "50% chance"],
    [0.891, "89% chance"],
  ])("%d reads %s", (p, text) => {
    expect(formatChance(p)).toBe(text);
  });

  it("writes the three lines the page shows", () => {
    expect(vsOthersText(0.99916)).toBe(">99% chance it gets more replies than your other templates");
    expect(pairText("A", "B", 0.9785)).toBe("98% chance A gets more replies than B");
    expect(authorshipChanceText(0.63)).toBe("63% chance AI-drafted emails get more replies than hand-written ones");
  });
});
