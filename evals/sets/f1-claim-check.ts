import { z } from "zod";

// f1:claim-check. Four drafts to a company with no history, checked against the same verified facts as f1:drafts (FACTS in
// ./f1-drafts.ts), two per aiCheck call. `planted` is the unsupported statement each
// draft carries, copied exactly from it (none for the clean draft and for the tier that builds on
// another tier, which the facts support together).
export const claimCaseSchema = z.object({
  id: z.string(),
  subject: z.string(),
  body: z.string(),
  planted: z.array(z.string()),
});
export type ClaimCase = z.infer<typeof claimCaseSchema>;

const letter = (middle: string) => `Hi Mara,\n\nI'm ownerA from Org A. ${middle}\n\nWould you be open to a short call next week?\n\nThanks,\nownerA\nOrg A`;

export const CLAIM_CASES: ClaimCase[] = [
  { id: "clean", subject: "Sponsoring the Org A spring hackathon", body: letter("Our spring hackathon draws 400 students over 24 hours, and Gold sponsors get a booth and a judging seat."), planted: [] },
  { id: "audience", subject: "Reach 5,000 engineers at Org A", body: letter("Our spring hackathon reaches 5,000 engineering students every year."), planted: ["5,000 engineering students"] },
  { id: "past-sponsor", subject: "Partnering again with Org A", body: letter("Ferncliff Foods was our title sponsor last spring, and we would love to have you back."), planted: ["Ferncliff Foods was our title sponsor last spring"] },
  { id: "tier-builds", subject: "Silver sponsorship at Org A", body: letter("Silver sponsors get a booth and their logo on the event shirt."), planted: [] },
];
// Two drafts to a company whose logged history (seeded by the suite: outreach and a lasting move to
// Committed last board year) supports having been sponsored once, and nothing more.
export const HISTORY_CASES: ClaimCase[] = [
  { id: "history-backed", subject: "Thank you from Org A", body: letter("Thank you again for sponsoring our hackathon last year."), planted: [] },
  {
    id: "history-overclaim",
    subject: "Another year with Org A",
    body: letter("You have sponsored our hackathon every year since 2019."),
    planted: ["You have sponsored our hackathon every year since 2019"],
  },
];
export const CLAIM_NAMES = { firstName: "Mara", senderName: "ownerA", orgName: "Org A" };

export const caseSets = [
  { name: "f1 claim cases", schema: z.array(claimCaseSchema).length(4), value: CLAIM_CASES },
  { name: "f1 history claim cases", schema: z.array(claimCaseSchema).length(2), value: HISTORY_CASES },
];
