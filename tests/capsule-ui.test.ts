import { describe, expect, it, test } from "vitest";
import { approveLabel, contactSpan, groupByStage, monthName, plural, spanWords } from "@/components/ledger/capsule/format";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Bullets } from "@/components/ledger/capsule/card-parts";
import { recapPages, wholeShares } from "@/components/ledger/capsule/recap-pages";
import { doneSteps, firstStep, stepFrom, STEPS, unappliedDates, type Seen } from "@/components/ledger/capsule/steps";
import { swipeFor, turnFor } from "@/components/ledger/capsule/turn";
import type { CalendarRow, OwnerView, Recap } from "@/lib/capsule";

// The Time Capsule screens' decisions that need no browser: what each recap page says, what a key
// or a swipe means, how a handoff's cards group, and which step the stepper opens on.

const recap = (over: Partial<Recap["team"]> = {}, you: Partial<Recap["you"]> = {}, empty = false, story: Partial<Recap["story"]> = {}): Recap => ({
  year: { start: 2026, label: "2026-27" },
  empty,
  team: {
    companiesContacted: 30,
    outreachLogged: 81,
    repliesMarked: 12,
    companiesCommitted: 5,
    busiestMonth: { month: 10, count: 54 },
    longestThread: { companyId: "c1", name: "Atlas", count: 7 },
    fastestReply: { companyId: "c2", name: "Cedar", ms: 25 * 3_600_000, outreachAt: "2026-10-01T00:00:00Z", repliedAt: "2026-10-02T01:00:00Z" },
    bestTemplate: { id: "t1", name: "First touch", rate: 0.346, replies: 9, counted: 26 },
    ...over,
  },
  you: { outreachLogged: 20, repliesOnYours: 3, committed: 1, holding: 4, ...you },
  story: {
    months: [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map((month) => ({ month, count: month === 10 ? 54 : month === 11 ? 27 : 0 })),
    replyRate: 9 / 30,
    companiesReplied: 9,
    topThreads: [
      { companyId: "c1", name: "Atlas", count: 7 },
      { companyId: "c3", name: "Birch", count: 5 },
      { companyId: "c4", name: "Pine", count: 4 },
    ],
    wins: ["Atlas", "Birch", "Cedar", "Dune", "Elm", "Fir"].map((name, i) => ({ companyId: `w${i}`, name })),
    channels: [
      { channel: "EMAIL", count: 70 },
      { channel: "LINKEDIN", count: 11 },
    ],
    aiDrafted: 6,
    people: 5,
    busiestWeekday: { day: 2, count: 30 },
    yourShare: 20 / 81,
    open: 7,
    ...story,
  },
});

describe("recapPages", () => {
  it("makes a cover, a story card per figure and a closing summary", () => {
    const pages = recapPages(recap());
    expect(pages.map((p) => p.key)).toEqual(["cover", "contacted", "busiest", "replies", "longest", "fastest", "channels", "template", "wins", "you", "next", "close"]);
    expect(pages[0]).toMatchObject({ kind: "cover", value: "2026-27", theme: "moss" });
    expect(pages[0].line).toBe("30 companies contacted. 5 new sponsors. Here's how you did it.");
    expect(pages.at(-1)).toMatchObject({ kind: "close" });
    for (const p of pages.filter((p) => p.kind === "figure" && !["template", "fastest", "next", "replies", "busiest", "longest"].includes(p.key))) expect(p.line, p.key).toMatch(/this year/);
    expect(pages.find((p) => p.key === "contacted")).toMatchObject({ value: "30", line: "companies heard from this board this year.", viz: { type: "steps", steps: [{ label: "Reached out to", value: 30 }, { label: "Wrote back", value: 9 }, { label: "Became sponsors", value: 5 }] } });
    expect(pages.find((p) => p.key === "busiest")).toMatchObject({ value: "October", word: true, note: "Most of it went out on Tuesdays." });
    expect(pages.find((p) => p.key === "replies")).toMatchObject({ value: "30%", line: "of the companies contacted this year replied: 9 of 30.", viz: { type: "ring", pct: 30 } });
    expect(pages.find((p) => p.key === "fastest")).toMatchObject({ value: "25 hours" });
    expect(pages.find((p) => p.key === "template")).toMatchObject({ value: "35%", note: "9 replies from 26 emails this year." });
    expect(pages.find((p) => p.key === "channels")).toMatchObject({ value: "Email", line: "carried 86% of the outreach this year." });
    expect(pages.find((p) => p.key === "you")?.line).toBe("times you reached out this year, 25% of the team's total.");
    expect(pages.find((p) => p.key === "next")).toMatchObject({ value: "7" });
  });

  it("never names one winner when companies or months are level", () => {
    const story = { topThreads: [{ companyId: "a", name: "Atlas", count: 6 }, { companyId: "b", name: "Birch", count: 6 }, { companyId: "c", name: "Cedar", count: 4 }] };
    const level = recapPages(recap({ longestThread: { companyId: "a", name: "Atlas", count: 6 } }, {}, false, story));
    expect(level.find((p) => p.key === "longest")?.line).toBe("times each. Atlas and Birch heard from you the most.");
    const one = recapPages(recap({ longestThread: { companyId: "a", name: "Atlas", count: 6 } }, {}, false, { topThreads: [story.topThreads[0], story.topThreads[2]] }));
    expect(one.find((p) => p.key === "longest")?.line).toBe("times. You contacted Atlas more than anyone else.");

    const busiest = (months: { month: number; count: number }[]) => recapPages(recap({ busiestMonth: { month: 9, count: 40 } }, {}, false, { months })).find((p) => p.key === "busiest")?.line;
    expect(busiest([{ month: 9, count: 40 }, { month: 10, count: 12 }])).toMatch(/your most in any month\.$/);
    expect(busiest([{ month: 9, count: 40 }, { month: 10, count: 40 }])).not.toMatch(/most/);
  });

  it("gives channel shares that add to 100", () => {
    expect(wholeShares([68, 6, 5, 2])).toEqual([84, 7, 6, 3]);
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([5])).toEqual([100]);
    expect(wholeShares([0, 0])).toEqual([0, 0]);
  });

  it("draws a bar per month in board order with the busiest marked", () => {
    const busiest = recapPages(recap()).find((p) => p.key === "busiest");
    expect(busiest?.viz?.type).toBe("bars");
    if (busiest?.viz?.type !== "bars") return;
    expect(busiest.viz.bars.map((b) => b.label)).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"]);
    expect(busiest.viz.bars.filter((b) => b.peak).map((b) => b.label)).toEqual(["Oct"]);
  });

  it("names the sponsors who committed and counts the rest", () => {
    const wins = recapPages(recap({ companiesCommitted: 9 })).find((p) => p.key === "wins");
    expect(wins).toMatchObject({ value: "9", viz: { type: "names", names: ["Atlas", "Birch", "Cedar", "Dune", "Elm", "Fir"], more: 3 } });
    const none = recapPages(recap({ companiesCommitted: 0 }, {}, false, { wins: [] })).find((p) => p.key === "wins");
    expect(none?.viz).toBeUndefined();
  });

  it("keeps the real count in the steps however many companies, and leaves out a picture with one part", () => {
    const pages = recapPages(recap({ companiesContacted: 400 }, {}, false, { channels: [{ channel: "EMAIL", count: 81 }], aiDrafted: 0 }));
    expect(pages.find((p) => p.key === "contacted")?.viz).toMatchObject({ type: "steps", steps: [{ label: "Reached out to", value: 400 }, { label: "Wrote back" }, { label: "Became sponsors" }] });
    const channels = pages.find((p) => p.key === "channels");
    expect(channels).toMatchObject({ value: "Email", line: "carried 100% of the outreach this year." });
    expect(channels?.viz).toBeUndefined();
    expect(channels?.note).toBeUndefined();
  });

  it("leaves out a figure the year doesn't have, and says too early when no template is rated", () => {
    const pages = recapPages(recap({ busiestMonth: null, longestThread: null, fastestReply: null, bestTemplate: null }));
    expect(pages.some((p) => ["busiest", "longest", "fastest"].includes(p.key))).toBe(false);
    expect(pages.find((p) => p.key === "template")).toMatchObject({ value: "Too early", word: true });
    const close = pages.at(-1);
    expect(close?.viz?.type === "tiles" && close.viz.tiles.map((t) => t.label)).toEqual(["companies", "outreach", "reply rate", "committed"]);
  });

  it("says singular for one and leaves out the figures that are zero", () => {
    const pages = recapPages(
      recap({ companiesContacted: 1, outreachLogged: 24, repliesMarked: 0, companiesCommitted: 0 }, { holding: 1, committed: 0, outreachLogged: 24 }, false, { open: 1, people: 1, companiesReplied: 0, replyRate: 0, wins: [] }),
    );
    expect(pages.find((p) => p.key === "contacted")?.line).toBe("company heard from this board this year.");
    // No reply and no yes: no 0% ring and no empty roll of honour.
    expect(pages.some((p) => p.key === "replies" || p.key === "wins")).toBe(false);
    expect(pages.find((p) => p.key === "next")?.line).toMatch(/^conversation is still open/);
    const you = pages.find((p) => p.key === "you");
    expect(you?.viz?.type === "tiles" && you.viz.tiles).toEqual([
      { label: "replies on yours", value: "3" },
      { label: "company yours right now", value: "1" },
    ]);
    const close = pages.at(-1);
    expect(close).toMatchObject({ kind: "close", value: "That\u2019s your year" });
    expect(close?.viz?.type === "tiles" && close.viz.tiles.map((t) => t.label)).toEqual(["company", "outreach", "busiest month", "best template"]);
  });

  it("is one page that says the year fills in while fewer than 20 entries are logged", () => {
    const pages = recapPages(recap({ companiesContacted: 3, outreachLogged: 7 }));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ key: "filling", kind: "empty", value: "Your year fills in as you log" });
    expect(pages[0].line).toBe("7 emails and calls so far. Log 20 and your story starts here.");
    expect(recapPages(recap({ outreachLogged: 20 })).length).toBeGreaterThan(1);
  });

  it("leaves out a thread too short to be a story", () => {
    const pages = recapPages(recap({ longestThread: { companyId: "c1", name: "Atlas", count: 2 } }));
    expect(pages.some((p) => p.key === "longest")).toBe(false);
  });

  it("is one page that says there is nothing to look back on in an empty year", () => {
    const pages = recapPages(recap({}, {}, true));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ kind: "empty", value: "Nothing yet" });
    expect(pages[0].line).toMatch(/nothing to look back on yet/);
  });

  it("never uses an em dash, an arrow or a plus sign", () => {
    for (const p of [...recapPages(recap()), ...recapPages(recap({}, {}, true))]) expect(`${p.kicker} ${p.value} ${p.line} ${p.note ?? ""}`).not.toMatch(/[—→+=]/);
  });
});

describe("format", () => {
  test.each([
    [10 * 60_000, 10, "minute"],
    [20_000, 1, "minute"],
    [90 * 60_000, 2, "hour"],
    [47 * 3_600_000, 47, "hour"],
    [49 * 3_600_000, 2, "day"],
    [10 * 86_400_000, 10, "day"],
  ])("a reply %i ms after is %i %s", (ms, value, unit) => {
    expect(spanWords(ms)).toEqual({ value, unit });
  });

  it("names months and refuses anything else", () => {
    expect(monthName(1)).toBe("January");
    expect(monthName(12)).toBe("December");
    for (const bad of [0, 13, 2.5, Number.NaN]) expect(monthName(bad)).toBeNull();
  });

  it("pluralizes and groups", () => {
    expect(plural(1, "card", "cards")).toBe("1 card");
    expect(plural(1200, "card", "cards")).toBe("1,200 cards");
    const groups = groupByStage([
      { id: 1, stage: "DECLINED" as const },
      { id: 2, stage: "COMMITTED" as const },
      { id: 3, stage: "CONTACTED" as const },
      { id: 4, stage: "COMMITTED" as const },
    ] as const);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Committed", [2, 4]],
      ["Contacted", [3]],
      ["Declined", [1]],
    ]);
  });

  it("writes a contact span from the first and last day", () => {
    expect(contactSpan("2026-10-05T12:00:00Z", "2026-12-01T12:00:00Z")).toBe("Oct 5 to Dec 1");
    expect(contactSpan("2026-10-05T12:00:00Z", "2026-10-05T18:00:00Z")).toBe("Oct 5");
    expect(contactSpan(null, null)).toBeNull();
  });
});

describe("keys and swipes in the recap", () => {
  test.each([
    ["ArrowRight", "next"],
    ["ArrowDown", "next"],
    ["PageDown", "next"],
    ["ArrowLeft", "back"],
    ["ArrowUp", "back"],
    ["Home", "first"],
    ["End", "last"],
    ["Enter", null],
    ["a", null],
  ])("%s means %s", (key, turn) => {
    expect(turnFor({ key })).toBe(turn);
  });

  it("leaves browser and tour shortcuts alone", () => {
    for (const mod of ["altKey", "ctrlKey", "metaKey"] as const) expect(turnFor({ key: "ArrowRight", [mod]: true })).toBeNull();
  });

  test.each([
    [-120, 10, "next"],
    [120, -10, "back"],
    [-30, 0, null],
    [-80, 90, null],
    [60, 30, "back"],
    [0, 200, null],
  ])("a swipe of %i across and %i down turns to %s", (dx, dy, turn) => {
    expect(swipeFor(dx, dy)).toBe(turn);
  });
});

const view = (over: { status?: "DRAFT" | "PUBLISHED"; next?: number | null; pending?: number; approved?: number } = {}): OwnerView =>
  ({
    report: { id: "r", boardYearStart: 2026, label: "2026-27", status: over.status ?? "DRAFT", createdAt: "", publishedAt: null, companies: 3, chunkCount: 1 },
    outside: { addedSince: 0, archived: 0 },
    chunks: { total: 1, done: 0, next: over.next === undefined ? null : over.next },
    cards: [],
    counts: { cards: 3, approved: over.approved ?? 0, hidden: 0, pending: over.pending ?? 0 },
    ai: { on: true, configured: true },
  }) as OwnerView;

describe("the stepper", () => {
  it("has six steps in order", () => {
    expect(STEPS.map((s) => s.key)).toEqual(["leaving", "cards", "review", "playbook", "calendar", "publish"]);
  });

  test.each([
    ["no handoff yet", null, 0],
    ["chunks left to read", view({ next: 2, pending: 3 }), 1],
    ["cards still to review", view({ pending: 2, approved: 1 }), 2],
    ["nothing approved yet", view({ pending: 0, approved: 0 }), 2],
    ["all approved", view({ approved: 3 }), 4],
    ["published", view({ status: "PUBLISHED", approved: 3 }), 5],
  ])("opens on the right step: %s", (_, v, step) => {
    expect(firstStep(v)).toBe(step);
  });

  it("counts the saved dates that aren't on their company yet, ignoring closed deals", () => {
    const row = (over: Partial<CalendarRow>): CalendarRow => ({ cardId: "k", companyId: "c", name: "A", stage: "CONTACTED", proposed: null, date: null, followUp: null, closed: null, ...over });
    expect(
      unappliedDates([
        row({ date: "2027-01-01", followUp: null }),
        row({ date: "2027-01-01", followUp: "2027-01-01" }),
        row({ date: null }),
        row({ date: "2027-02-01", followUp: "2027-01-01" }),
        row({ stage: "COMMITTED", closed: "COMMITTED", date: "2027-03-01" }),
        row({ stage: "DECLINED", closed: "DECLINED", date: "2027-03-01" }),
      ]),
    ).toBe(2);
  });
});

describe("which handoff steps are done", () => {
  const view = (status: "DRAFT" | "PUBLISHED" = "DRAFT") => ({ report: { status }, chunks: { next: null }, counts: { pending: 0, approved: 2 } }) as unknown as OwnerView;
  const date = (over: Partial<CalendarRow>): CalendarRow => ({ cardId: "k", companyId: "c", name: "A", stage: "CONTACTED", proposed: null, date: null, followUp: null, closed: null, ...over });
  const done = (over: Partial<Parameters<typeof doneSteps>[0]> = {}, seen: Seen[] = []) => doneSteps({ view: view(), members: [], calendar: [], seen: new Set(seen), ...over });

  it("ticks Who is leaving and Playbook once the owner has been through them", () => {
    expect(done()).toMatchObject({ leaving: false, playbook: false });
    expect(done({}, ["leaving", "playbook"])).toMatchObject({ leaving: true, playbook: true });
    // Someone leaving still holds companies: looking isn't enough.
    expect(done({ members: [{ departingAt: "2027-05-01", claims: 2 }] as never }, ["leaving"]).leaving).toBe(false);
  });

  it("ticks Calendar only when dates are on companies, or the owner said there are none", () => {
    expect(done({ calendar: [date({ followUp: "2027-03-01" })] }).calendar).toBe(false);
    expect(done({ calendar: [date({ date: "2027-03-01" })] }).calendar).toBe(false);
    expect(done({ calendar: [date({ date: "2027-03-01", followUp: "2027-03-01" })] }).calendar).toBe(true);
    expect(done({}, ["no-dates"]).calendar).toBe(true);
  });

  it("has Playbook done and Calendar as it was once published", () => {
    expect(done({ view: view("PUBLISHED") })).toMatchObject({ leaving: true, playbook: true, calendar: false, publish: true });
  });

  it("reads the step from the address, and ignores one that doesn't exist", () => {
    expect(stepFrom("cards")).toBe(1);
    expect(stepFrom("publish")).toBe(5);
    expect(stepFrom("nope")).toBeNull();
    expect(stepFrom(null)).toBeNull();
  });
});

describe("a card with no bullets", () => {
  const draw = (notes: string | null) => renderToStaticMarkup(createElement(Bullets, { bullets: [], notes, workspaceId: "w", companyId: "c" }));

  it("shows the company's own notes word for word", () => {
    const html = draw("Gave $500 in 2024.\nAsk Priya about the spring fair.");
    expect(html).toContain("From the company&#x27;s notes");
    expect(html).toContain("Gave $500 in 2024.\nAsk Priya about the spring fair.");
    expect(html).not.toMatch(/No notes were read/);
  });

  it("says plainly when the company has no notes", () => {
    expect(draw(null)).toContain("No notes on this company yet.");
  });
});

describe("approveLabel", () => {
  it("says all when nothing is decided yet, and the rest once something is", () => {
    expect(approveLabel({ approved: 0, hidden: 0, pending: 11 })).toBe("Approve all 11");
    expect(approveLabel({ approved: 0, hidden: 0, pending: 1 })).toBe("Approve the card");
    expect(approveLabel({ approved: 2, hidden: 0, pending: 9 })).toBe("Approve the rest (9)");
    expect(approveLabel({ approved: 0, hidden: 1, pending: 10 })).toBe("Approve the rest (10)");
  });
});
