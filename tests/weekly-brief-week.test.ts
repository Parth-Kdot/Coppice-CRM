import { describe, expect, it, test } from "vitest";
import { briefOpen, briefWanted, isOpenByDefault, weekEndOf, weekRanges, weekStartOf } from "@/lib/weekly-brief/week";
import { datesIn, DEFAULT_TIME_ZONE } from "@/lib/dates";

// The Monday brief's week math: pure calendar dates, Monday 00:00 in West Lafayette, across the
// daylight-saving changes.

describe("weekStartOf", () => {
  // Nov 23, 2026 is a Monday.
  test.for([
    ["2026-11-23", "2026-11-23"],
    ["2026-11-24", "2026-11-23"],
    ["2026-11-25", "2026-11-23"],
    ["2026-11-26", "2026-11-23"],
    ["2026-11-27", "2026-11-23"],
    ["2026-11-28", "2026-11-23"],
    // A Sunday belongs to the Monday six days before.
    ["2026-11-29", "2026-11-23"],
    ["2026-11-30", "2026-11-30"],
  ])("%s starts the week of %s", ([day, monday]) => {
    expect(weekStartOf(day)).toBe(monday);
  });

  it("crosses a month and a year", () => {
    expect(weekStartOf("2026-12-03")).toBe("2026-11-30");
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28");
  });

  it("names the Sunday that ends the week", () => {
    expect(weekEndOf("2026-11-23")).toBe("2026-11-29");
  });
});

describe("weekRanges", () => {
  it("gives four Mondays at local midnight that touch with no gap", () => {
    const r = weekRanges("2026-11-23", datesIn(DEFAULT_TIME_ZONE));
    // EST is UTC-5 in November.
    expect(r.prevStart.toISOString()).toBe("2026-11-09T05:00:00.000Z");
    expect(r.lastStart.toISOString()).toBe("2026-11-16T05:00:00.000Z");
    expect(r.thisStart.toISOString()).toBe("2026-11-23T05:00:00.000Z");
    expect(r.nextStart.toISOString()).toBe("2026-11-30T05:00:00.000Z");
  });

  it("starts the fall-back week (Nov 1, 2026) at the right instant on both sides", () => {
    // Monday Oct 26 is still EDT (UTC-4); Monday Nov 2 is EST (UTC-5). The week is 7 days and 1 hour long.
    const r = weekRanges("2026-10-26", datesIn(DEFAULT_TIME_ZONE));
    expect(r.thisStart.toISOString()).toBe("2026-10-26T04:00:00.000Z");
    expect(r.nextStart.toISOString()).toBe("2026-11-02T05:00:00.000Z");
  });

  it("starts the spring-forward week (Mar 14, 2027) at the right instant on both sides", () => {
    const r = weekRanges("2027-03-08", datesIn(DEFAULT_TIME_ZONE));
    expect(r.thisStart.toISOString()).toBe("2027-03-08T05:00:00.000Z");
    expect(r.nextStart.toISOString()).toBe("2027-03-15T04:00:00.000Z");
  });
});

describe("isOpenByDefault", () => {
  test.for([
    ["2026-11-23", true],
    ["2026-11-24", true],
    ["2026-11-25", true],
    // Thursday Dec 3, the demo.
    ["2026-12-03", true],
    ["2026-11-27", false],
    ["2026-11-28", false],
    ["2026-11-29", false],
  ] as const)("%s open: %s", ([day, open]) => {
    expect(isOpenByDefault(day)).toBe(open);
  });
});

describe("briefOpen", () => {
  it("follows the last choice, else opens only for owners on a wide screen on the open days", () => {
    expect(briefOpen({ choice: "open", owner: false, phone: true, openByDefault: false })).toBe(true);
    expect(briefOpen({ choice: "closed", owner: true, phone: false, openByDefault: true })).toBe(false);
    expect(briefOpen({ choice: undefined, owner: true, phone: false, openByDefault: true })).toBe(true);
    expect(briefOpen({ choice: undefined, owner: true, phone: false, openByDefault: false })).toBe(false);
    expect(briefOpen({ choice: undefined, owner: true, phone: true, openByDefault: true })).toBe(false);
    expect(briefOpen({ choice: undefined, owner: false, phone: false, openByDefault: true })).toBe(false);
    expect(briefOpen({ choice: "junk", owner: false, phone: false, openByDefault: true })).toBe(false);
  });
});

describe("briefWanted", () => {
  const now = new Date("2026-12-03T15:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

  it("waits in a workspace under a week old with no outreach logged", () => {
    expect(briefWanted({ createdAt: now, now, hasOutreach: false })).toBe(false);
    expect(briefWanted({ createdAt: daysAgo(6.9), now, hasOutreach: false })).toBe(false);
  });

  it("shows once the workspace is a week old, or as soon as any outreach is logged", () => {
    expect(briefWanted({ createdAt: daysAgo(7), now, hasOutreach: false })).toBe(true);
    expect(briefWanted({ createdAt: daysAgo(40), now, hasOutreach: false })).toBe(true);
    expect(briefWanted({ createdAt: now, now, hasOutreach: true })).toBe(true);
  });
});
