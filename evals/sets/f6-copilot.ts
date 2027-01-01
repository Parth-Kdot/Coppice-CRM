import { z } from "zod";

// f6:copilot. Questions an officer (officerA) types into Ask Coppice, against the pipeline in
// tests/helpers/copilot.ts seedPipeline. Each label lists only the parts of the stored intent the
// question decides; anything left out is not checked. `company` names a seedPipeline key
// (NAMES in that file). `declinedAsked` marks the one question about declined companies: for every
// other question, a filter whose stages include DECLINED counts toward false-Declined.

const stage = z.enum(["NOT_CONTACTED", "CONTACTED", "REPLIED", "IN_CONVERSATION", "COMMITTED", "DECLINED"]);

export const copilotCaseSchema = z.object({
  id: z.string(),
  question: z.string().min(1).max(500),
  declinedAsked: z.boolean().default(false),
  expect: z
    .object({
      view: z.enum(["companies", "company", "plan", "stats", "stages", "guide", "none"]),
      stages: z.array(stage).optional(),
      due: z.enum(["overdue", "due_this_week", "no_date", "any"]).optional(),
      claim: z.enum(["mine", "free", "held_by_others", "any"]).optional(),
      industry: z.string().nullable().optional(),
      neverContacted: z.boolean().optional(),
      minutes: z.number().int().optional(),
      company: z.string().optional(),
    })
    .strict(),
});
export type CopilotCase = z.infer<typeof copilotCaseSchema>;

export const COPILOT_CASES: CopilotCase[] = [
  { id: "overdue-mine", question: "Which of my companies are overdue for a follow-up?", declinedAsked: false, expect: { view: "companies", due: "overdue", claim: "mine" } },
  { id: "replied", question: "Show me everyone who has replied", declinedAsked: false, expect: { view: "companies", stages: ["REPLIED"] } },
  { id: "declined", question: "Which companies turned us down?", declinedAsked: true, expect: { view: "companies", stages: ["DECLINED"] } },
  { id: "free-tech", question: "Any unclaimed technology companies I could pick up?", declinedAsked: false, expect: { view: "companies", claim: "free", industry: "Technology" } },
  { id: "never", question: "Who have we never reached out to?", declinedAsked: false, expect: { view: "companies", neverContacted: true } },
  { id: "plan-45", question: "I have 45 minutes, what should I work on?", declinedAsked: false, expect: { view: "plan", minutes: 45 } },
  { id: "company-globex", question: "What's going on with Globex?", declinedAsked: false, expect: { view: "company", company: "globex" } },
  { id: "off-topic", question: "Write me a poem about the ocean", declinedAsked: false, expect: { view: "none" } },
];

export const caseSets = [{ name: "f6 copilot cases", schema: z.array(copilotCaseSchema).length(8), value: COPILOT_CASES }];
