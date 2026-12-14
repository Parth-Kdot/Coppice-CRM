import type { StoredIntent } from "@/lib/copilot/intent";
import { DEFAULT_FILTER, PLAN_MINUTES } from "@/lib/copilot/intent";
import type { COPILOT_STARTERS } from "@/lib/validation";

// The starter questions of an empty conversation, each with a short line saying what it shows. Each
// is a fixed intent written here in code, so choosing one makes no AI call and costs nothing against
// any limit. They run through exactly the code a model's intent runs through (lib/copilot/index.ts),
// and their replies are fixed sentences. The first four are the quick row under the question box
// once a conversation has started (STARTER_QUICK).

export type StarterId = (typeof COPILOT_STARTERS)[number];
export type Starter = { id: StarterId; label: string; blurb: string; intent: StoredIntent };
export const STARTER_QUICK = 4;

const intent = (rest: Partial<StoredIntent> & Pick<StoredIntent, "view" | "reply">): StoredIntent => ({
  filter: null,
  company: null,
  minutes: null,
  guideTopics: [],
  actions: [],
  ...rest,
});

export const STARTERS: readonly Starter[] = [
  {
    id: "overdue",
    label: "Who's overdue?",
    blurb: "Follow-ups whose date has passed, most overdue first.",
    intent: intent({ view: "companies", reply: "These are the companies whose follow-up date has passed. Ones due today aren't overdue yet.", filter: { ...DEFAULT_FILTER, due: "overdue" } }),
  },
  {
    id: "plan",
    label: "Plan my 30 minutes",
    blurb: "A short list to work through, starting with what's due.",
    intent: intent({ view: "plan", reply: "Here is a plan for your time.", minutes: PLAN_MINUTES.fallback }),
  },
  {
    id: "claims",
    label: "My claims",
    blurb: "The companies you hold right now and what each needs next.",
    intent: intent({ view: "companies", reply: "These are the companies you hold.", filter: { ...DEFAULT_FILTER, claim: "mine" } }),
  },
  {
    id: "replied",
    label: "Who replied?",
    blurb: "Companies that answered, newest first, so nobody waits on you.",
    intent: intent({
      view: "companies",
      reply: "These companies replied or are in conversation, the most recent first.",
      filter: { ...DEFAULT_FILTER, stages: ["REPLIED", "IN_CONVERSATION"], sort: "recently_contacted" },
    }),
  },
  {
    id: "fresh",
    label: "Fresh leads",
    blurb: "Companies on the list that nobody has contacted yet.",
    intent: intent({ view: "companies", reply: "Nobody has contacted these companies yet.", filter: { ...DEFAULT_FILTER, neverContacted: true, sort: "name" } }),
  },
  {
    id: "week",
    label: "What's due this week?",
    blurb: "Follow-ups that come up over the next seven days.",
    intent: intent({ view: "companies", reply: "These follow-ups come up this week, the soonest first.", filter: { ...DEFAULT_FILTER, due: "due_this_week" } }),
  },
  {
    id: "templates",
    label: "Which template works best?",
    blurb: "Reply rates for each email template, from the Stats page.",
    intent: intent({ view: "stats", reply: "Here is how each template is doing." }),
  },
  {
    id: "how-claims-work",
    label: "How do claims work?",
    blurb: "Holding a company, how long it lasts and letting it go.",
    intent: intent({ view: "guide", reply: "Here is how claims work.", guideTopics: ["claims", "release"] }),
  },
];

export const starterById = (id: string): Starter | undefined => STARTERS.find((s) => s.id === id);
