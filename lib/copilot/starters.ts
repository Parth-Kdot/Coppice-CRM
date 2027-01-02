import type { StoredIntent } from "@/lib/copilot/intent";
import { CODE_REPLIES, DEFAULT_FILTER, PLAN_MINUTES } from "@/lib/copilot/intent";
import type { COPILOT_STARTERS } from "@/lib/validation";

// The starter questions of an empty conversation. Each
// is a fixed intent written here in code, so choosing one makes no AI call and costs nothing against
// any limit. They run through exactly the code a model's intent runs through (lib/copilot/index.ts),
// and their replies are fixed sentences; a list's opens with the count, from headline.ts. The first four are the quick row under the question box
// once a conversation has started (STARTER_QUICK).

export type StarterId = (typeof COPILOT_STARTERS)[number];
export type Starter = { id: StarterId; label: string; intent: StoredIntent };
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
    intent: intent({ view: "companies", reply: CODE_REPLIES.companies, filter: { ...DEFAULT_FILTER, due: "overdue" } }),
  },
  {
    id: "plan",
    label: "Plan my 30 minutes",
    intent: intent({ view: "plan", reply: "Here is a plan for your time.", minutes: PLAN_MINUTES.fallback }),
  },
  {
    id: "claims",
    label: "My companies",
    intent: intent({ view: "companies", reply: CODE_REPLIES.companies, filter: { ...DEFAULT_FILTER, claim: "mine" } }),
  },
  {
    id: "replied",
    label: "Who replied?",
    intent: intent({
      view: "companies",
      reply: CODE_REPLIES.companies,
      filter: { ...DEFAULT_FILTER, stages: ["REPLIED", "IN_CONVERSATION"], sort: "recently_contacted" },
    }),
  },
  {
    id: "fresh",
    label: "Who's new?",
    intent: intent({ view: "companies", reply: CODE_REPLIES.companies, filter: { ...DEFAULT_FILTER, neverContacted: true, sort: "name" } }),
  },
  {
    id: "week",
    label: "What's due this week?",
    intent: intent({ view: "companies", reply: CODE_REPLIES.companies, filter: { ...DEFAULT_FILTER, due: "due_this_week" } }),
  },
  {
    id: "templates",
    label: "Which template works best?",
    intent: intent({ view: "stats", reply: "Here is how each template is doing." }),
  },
  {
    id: "how-claims-work",
    label: "How do claims work?",
    intent: intent({ view: "guide", reply: "Here is how claims work.", guideTopics: ["claims", "release"] }),
  },
];

export const starterById = (id: string): Starter | undefined => STARTERS.find((s) => s.id === id);
