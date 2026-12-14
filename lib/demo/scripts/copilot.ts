import type { Stage } from "@/generated/prisma/enums";
import { DEFAULT_FILTER, PLAN_MINUTES } from "@/lib/copilot/intent";
import type { CopilotFilter, CopilotIntent } from "@/lib/validation";

// The try-it workspace's Ask Coppice (lib/copilot). Pure: the question is matched against plain
// keywords to pick the intent a model would send ("who replied this month" is a list of companies
// that replied, "which companies are overdue" a list due now, "how do claims work" the guide).
// Code then checks it (lib/copilot/intent.ts checkIntent) and runs it like any other intent, so the
// rows, counts and chips on screen are always the workspace's own.

export type CopilotScriptInput = {
  question: string;
  industries: readonly string[];
  // The companies the conversation just showed, which a question may name.
  shown: readonly { id: string; name: string }[];
  guideIds: readonly string[];
};

const intent = (rest: Partial<CopilotIntent> & Pick<CopilotIntent, "view">): CopilotIntent => ({
  reply: "",
  filter: null,
  company: null,
  minutes: null,
  guideTopics: [],
  actions: [],
  ...rest,
});

// Guide topics by the words that point to them, in the order they are tried.
const GUIDE_WORDS: [string, RegExp][] = [
  ["release", /\brelease|let go|give up\b/],
  ["claims", /\bclaim/],
  ["logging", /\blog(?:ging)?\b|record (?:an? )?(?:email|outreach)/],
  ["queue", /\bqueue\b/],
  ["stages", /\bstages?\b|pipeline/],
  ["duplicates", /duplicate|look-?alike/],
  ["previous-versions", /previous version|undo|history of/],
  ["import", /\bimport|spreadsheet|csv\b/],
  ["templates-stats", /\btemplates?\b|reply rate|stats page/],
  ["drafts", /\bdraft/],
  ["research", /\bresearch|brief\b/],
  ["assistants", /assistant|mcp|claude|chatgpt/],
  ["roles", /\brole|owner|officer|invite/],
  ["ai-limits", /\bai (?:limit|credit)|credits?\b|limit/],
  ["tours", /\btour/],
];

const STAGE_WORDS: [Stage[], RegExp][] = [
  [["IN_CONVERSATION"], /in conversation|talking to|talks with/],
  [["COMMITTED"], /\bcommit|said yes|signed on|sponsors? (?:we have|so far)|on board\b/],
  [["DECLINED"], /\bdeclin|said no|turned (?:us )?down|rejected/],
  [["REPLIED", "IN_CONVERSATION"], /\brepl(?:y|ied|ies)|respond|answered|wrote back|got back/],
  [["NOT_CONTACTED"], /not (?:yet )?contacted|never (?:been )?contacted|nobody has (?:contacted|emailed|reached)|haven'?t (?:contacted|emailed|reached)|new leads?|fresh leads?|untouched/],
  [["CONTACTED"], /\b(?:contacted|emailed|reached out|waiting on)\b/],
];

// "tell me about Voltline Motors", "how is Voltline doing", "what's going on with Acme".
const ABOUT = /(?:tell me about|what about|how is|how's|what's (?:up|going on) with|status of|show me|look up|open)\s+(?:the\s+)?(.+?)(?:\s+doing)?[?.!]*$/i;

// "what should I say to Voltline Motors next", "how do I follow up with Acme", "next step for Acme".
const SAY_TO = /(?:(?:say|send|write|email) to|follow(?:-| )?up with|next (?:steps?|move) (?:for|with)|reach out to|get back to)\s+(?:the\s+)?(.+?)(?:\s+next)?[?.!]*$/i;

export function scriptedCopilot(input: CopilotScriptInput): CopilotIntent {
  const q = input.question.toLowerCase().replace(/\s+/g, " ").trim();

  // A company the conversation just showed, by name.
  const named = input.shown.find((s) => s.name.length >= 3 && q.includes(s.name.toLowerCase()));

  // How something works: the guide.
  if (/^(?:how|what|why|can|when|where|who can|is it)\b/.test(q) && !/^(?:how many|what companies|which|who)\b/.test(q) && !named) {
    const topics = GUIDE_WORDS.filter(([id, words]) => input.guideIds.includes(id) && words.test(q)).map(([id]) => id).slice(0, 2);
    if (topics.length > 0) return intent({ view: "guide", reply: "Here is what the guide says about that.", guideTopics: topics });
  }

  // A plan for a stretch of time.
  if (/\bplan\b|minutes|an hour|what should i do|where (?:do|should) i start/.test(q)) {
    const digits = q.match(/\b(\d{1,3})\s*(?:min|minutes)\b/)?.[1];
    const minutes = /an hour/.test(q) ? 60 : digits ? Number(digits) : PLAN_MINUTES.fallback;
    return intent({ view: "plan", minutes });
  }

  // The numbers.
  if (/reply rates?|stats\b|statistics|numbers|how are (?:we|our templates) doing|which template/.test(q)) return intent({ view: "stats" });

  // One company.
  if (named) return intent({ view: "company", company: { id: named.id, name: null } });
  const about = (input.question.trim().match(SAY_TO) ?? input.question.trim().match(ABOUT))?.[1]?.trim();
  if (about && !/\b(?:overdue|claims?|companies|sponsors|leads|stats|plan)\b/i.test(about)) return intent({ view: "company", company: { id: null, name: about } });

  // A list of companies.
  const filter: CopilotFilter = { ...DEFAULT_FILTER, stages: [] };
  let matched = false;
  for (const [stages, words] of STAGE_WORDS) {
    if (!words.test(q)) continue;
    if (stages.includes("NOT_CONTACTED")) filter.neverContacted = true;
    else filter.stages = [...new Set([...filter.stages, ...stages])];
    matched = true;
    // "replied" also matches inside "never replied"; one stage group is enough.
    break;
  }
  if (/overdue|late\b|behind|past due|slipped/.test(q)) {
    filter.due = "overdue";
    matched = true;
  } else if (/this week|due soon|coming up|upcoming/.test(q)) {
    filter.due = "due_this_week";
    matched = true;
  } else if (/\bno (?:follow-?ups?|(?:follow-?up )?dates?|next step)\b|without (?:a |any )?(?:follow-?ups?|(?:follow-?up )?dates?)|nothing (?:scheduled|planned)|(?:aren'?t|not) scheduled/.test(q)) {
    filter.due = "no_date";
    matched = true;
  }
  if (/\bmy (?:claims|companies|leads)|\bi (?:hold|claimed|have claimed)|\bmine\b/.test(q)) {
    filter.claim = "mine";
    matched = true;
  } else if (/unclaimed|free to claim|nobody (?:holds|has claimed)|available/.test(q)) {
    filter.claim = "free";
    matched = true;
  } else if (/teammates?|others hold|held by (?:others|someone)|someone else/.test(q)) {
    filter.claim = "held_by_others";
    matched = true;
  }
  const industry = input.industries.find((i) => {
    const name = i.toLowerCase();
    return q.includes(name) || name.split(/[^a-z]+/).some((w) => w.length >= 5 && q.includes(w));
  });
  if (industry) {
    filter.industry = industry;
    matched = true;
  }
  if (/recent|lately|this month|last week|this week/.test(q) && filter.due === "any") filter.sort = "recently_contacted";
  if (/alphabetical|by name|a to z/.test(q)) filter.sort = "name";
  if (matched || /\b(?:companies|sponsors|leads|who|which|list|show)\b/.test(q)) return intent({ view: "companies", filter });

  return intent({ view: "none", reply: "Try asking who is overdue, who replied, or how claims work." });
}
