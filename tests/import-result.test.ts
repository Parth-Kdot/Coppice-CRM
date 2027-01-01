import { describe, expect, test } from "vitest";
import { whatHappened } from "@/components/importer/result";
import { addDays, datesIn, DEFAULT_TIME_ZONE, formatYmd } from "@/lib/dates";

const dates = datesIn(DEFAULT_TIME_ZONE);

// The lines on the import's result screen: one short sentence for each thing that happened.
describe("whatHappened", () => {
  test.each([
    [{}, 7, []],
    [{ NOT_CONTACTED: 1 }, 7, ["1 fresh lead is ready to claim."]],
    [{ NOT_CONTACTED: 5, COMMITTED: 1, DECLINED: 1 }, 7, ["5 fresh leads are ready to claim.", "1 Committed and 1 Declined stay on file."]],
    [{ DECLINED: 2 }, 7, ["2 that declined stay on file."]],
    [{ CONTACTED: 1 }, 0, ["1 you already emailed is on the board with no follow-up date."]],
  ])("%j", (stages, days, lines) => {
    expect(whatHappened(stages, days, dates)).toEqual(lines);
  });

  test("names the day the emailed ones come back", () => {
    expect(whatHappened({ CONTACTED: 1, REPLIED: 1 }, 7, dates)).toEqual([expect.stringMatching(/^2 you already emailed come back to your queue on [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}\.$/)]);
  });

  // Kiritimati is a day ahead of Honolulu at every moment, so one of them differs from this machine's zone.
  test.each(["Pacific/Kiritimati", "Pacific/Honolulu"])("counts from today in %s", (zone) => {
    const there = datesIn(zone);
    const back = formatYmd(addDays(there.dayString(new Date()), 7), { weekday: "short", month: "short", day: "numeric" });
    expect(whatHappened({ CONTACTED: 1 }, 7, there)).toEqual([`1 you already emailed comes back to your queue on ${back}.`]);
  });
});
