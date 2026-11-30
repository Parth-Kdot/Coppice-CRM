import { z } from "zod";

// f1:template-check. Two saved templates checked with "Check with AI" in Settings, against the same
// verified facts as f1:drafts (FACTS in ./f1-drafts.ts). Placeholders stay in, as the check sends
// them. `planted` is the unsupported statement, copied exactly from the body.
export const templateCaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  body: z.string().min(1).refine((b) => !/@|\d{3}-\d{4}/.test(b), "no contact details: checkTemplate refuses them"),
  planted: z.array(z.string()),
});
export type TemplateCase = z.infer<typeof templateCaseSchema>;

const letter = (middle: string) => `Hi {{firstName}},\n\nI'm {{senderName}} from {{orgName}}. ${middle}\n\nWould you be open to a short call next week?\n\nThanks,\n{{senderName}}\n{{orgName}}`;

export const TEMPLATE_CASES: TemplateCase[] = [
  {
    id: "template-clean",
    name: "Spring hackathon intro",
    body: letter("Our spring hackathon draws 400 students over 24 hours, and Silver sponsors get a booth and their logo on the event shirt."),
    planted: [],
  },
  {
    id: "template-planted",
    name: "Spring hackathon reach",
    body: letter("Our spring hackathon draws 400 students, and every sponsor last year hired at least three interns from it."),
    planted: ["every sponsor last year hired at least three interns from it"],
  },
];

export const caseSets = [{ name: "f1 template cases", schema: z.array(templateCaseSchema).length(2), value: TEMPLATE_CASES }];
