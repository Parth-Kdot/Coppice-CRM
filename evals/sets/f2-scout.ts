import { z } from "zod";

// f2:scout. Prospect Scout on the recorded peer-club logo wall and career fair list in
// tests/helpers/scout.ts (served by a fake internet, so nothing real is fetched). The suite reads
// the expected names from that helper; this set holds only what the eval adds on top.
//   existing:  a company saved before the run, which must come back as already in the workspace
//              and never as a new suggestion.
//   neverKept: people and headings on the page that must never be kept as companies.
export const scoutCaseSchema = z.object({
  id: z.string(),
  existing: z.string().min(1),
  neverKept: z.array(z.string().min(2)).min(1),
});
export type ScoutCase = z.infer<typeof scoutCaseSchema>;

export const SCOUT_CASE: ScoutCase = {
  id: "logo-wall-and-fair",
  existing: "Caterpillar",
  neverKept: ["Jane Doe", "Dr. Patel", "Gold Sponsors", "Platinum Tier", "HackRiverbend"],
};

export const caseSets = [{ name: "f2 scout case", schema: scoutCaseSchema, value: SCOUT_CASE }];
