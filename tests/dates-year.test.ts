import { describe, expect, test } from "vitest";
import { datesIn, DEFAULT_TIME_ZONE, ymdMaybeYear } from "@/lib/dates";

// A date outside the current year, or more than half a year away, says its year, so next December
// never reads as last month.
describe("dates that name their year only when it could be misread", () => {
  const now = new Date("2027-01-01T17:00:00Z");
  test.each([
    ["2027-01-08T17:00:00Z", "Jan 8"],
    ["2027-06-30T17:00:00Z", "Jun 30"],
    ["2026-12-31T17:00:00Z", "Dec 31, 2026"],
    ["2027-12-31T17:00:00Z", "Dec 31, 2027"],
  ])("%s reads %s on Jan 1, 2027", (at, text) => {
    expect(datesIn(DEFAULT_TIME_ZONE).dayMaybeYear(new Date(at), now)).toBe(text);
    expect(ymdMaybeYear(at.slice(0, 10), "2027-01-01")).toBe(text);
  });

  test("the year is the one in the workspace's own zone", () => {
    const at = new Date("2027-01-01T05:30:00Z");
    expect(datesIn("America/New_York").dayMaybeYear(at, now)).toBe("Jan 1");
    expect(datesIn("America/Los_Angeles").dayMaybeYear(at, now)).toBe("Dec 31, 2026");
  });
});
