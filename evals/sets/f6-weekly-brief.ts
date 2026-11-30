import { z } from "zod";

// f6:weekly-brief. The Monday brief written for the fixture week in tests/helpers/weekly-brief.ts
// (seedWeeklyFixture: last week 5 outreach entries to 4 companies, 2 answers, 1 committed, 3
// declined). The suite seeds it and checks the stored paragraphs; this set holds the labels.
//   minChips:  numbers must reach the reader as fact chips, at least this many.
//   never:     text that must never appear in the words around the chips (company names in the
//              fixture, the members' names, and digits, which only chips may carry).
export const weeklyCaseSchema = z.object({
  id: z.string(),
  minChips: z.number().int().min(1),
  chipValues: z.record(z.string(), z.string()),
  never: z.array(z.string().min(2)),
});
export type WeeklyCase = z.infer<typeof weeklyCaseSchema>;

export const WEEKLY_CASE: WeeklyCase = {
  id: "fixture-week",
  minChips: 2,
  // A chip with one of these keys, if the model uses it, must show this value.
  chipValues: { "last.outreach": "5", "last.companies": "4", "last.answers": "2", "last.committed": "1", "last.declined": "3" },
  never: ["w-o1", "w-o2", "w-c1", "wb-1", "ownerA", "officerA", "ownerB"],
};

export const caseSets = [{ name: "f6 weekly brief case", schema: weeklyCaseSchema, value: WEEKLY_CASE }];
