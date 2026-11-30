import { z } from "zod";

// f7: Explain these numbers runs twice on the same stats fixture, and the Template Lab proposes
// variants for one template whose numbers are all in verified facts. Synthetic, written by hand.

export const EXPLAIN_RUNS = ["explain-1", "explain-2"];

export const labCaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  body: z.string().min(1),
  facts: z.array(z.string().min(1)).min(1),
  // Each kept variant must keep every placeholder and add no number the facts don't hold.
  minKept: z.number().int().min(1),
});
export type LabCase = z.infer<typeof labCaseSchema>;

export const LAB_CASE: LabCase = {
  id: "lab-alumni",
  name: "Alumni angle",
  body: `Hi {{firstName}},

I'm {{senderName}} from {{orgName}}. Our spring hackathon brings together 400 students for a weekend of building, and alumni from your team have judged before.

Would you be open to a 15 minute call next week about sponsoring?

Thanks,
{{senderName}}
{{orgName}}`,
  facts: [
    "The spring hackathon draws 400 students.",
    "Gold sponsors get a booth and a judging seat.",
    "Silver sponsors get their logo on the event shirt.",
  ],
  minKept: 1,
};

export const caseSets = [
  { name: "f7 explain runs", schema: z.array(z.string().min(1)).min(1), value: EXPLAIN_RUNS },
  { name: "f7 lab case", schema: labCaseSchema, value: LAB_CASE },
];
