import type { Stage } from "@/generated/prisma/enums";
import { asksStageCounts, CANT_CHANGE, DEFAULT_FILTER, isChangeRequest, PLAN_MINUTES } from "@/lib/copilot/intent";
import type { CopilotFilter, CopilotIntent } from "@/lib/validation";

// The try-it workspace's Ask Coppice (lib/copilot). Pure: the question is matched against plain
// keywords to pick the intent a model would send ("who replied this month" is a list of companies
// that replied, "which companies are overdue" a list due now, "how do claims work" the guide).
// Code then checks it (lib/copilot/intent.ts checkIntent) and runs it like any other intent, so the
// rows, counts and chips on screen are always the workspace's own.
//
// A question the outreach log can't answer (money, amounts, anything off topic), or one the script
// doesn't understand, gets an honest "none" answer with questions to try, never a stock list.

export type CopilotScriptInput = {
  question: string;
  industries: readonly string[];
  // The companies the conversation just showed, which a question may name.
  shown: readonly { id: string; name: string }[];
  guideIds: readonly string[];
  // Every company and member of the workspace, so a question can name any of them.
  companies?: readonly { id: string; name: string }[];
  people?: readonly { id: string; name: string }[];
};

// Replies for the "none" view. No digits, dates or number words ("one"), so they pass the reply
// checks (lib/copilot/intent.ts replyProblem) instead of being swapped for the generic sentence.
export const CANT_ANSWER_MONEY =
  "I can't answer that from your outreach log. Coppice tracks who was contacted, their replies and stages, not amounts. The demo answers a fixed set of questions. Sign in to ask your own.";
export const CANT_ANSWER_OTHER =
  "I can't answer that from your outreach log. Coppice tracks who was contacted, their replies, stages and claims. The demo answers a fixed set of questions. Sign in to ask your own.";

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
  // Asked before "replied", which it contains: still waiting on an answer.
  [["CONTACTED"], /waiting (?:on|for)(?: a| an| their)? (?:repl|answer|response)|no (?:reply|replies|response|answer)|(?:haven'?t|hasn'?t|didn'?t|never|not) (?:yet )?(?:replied|responded|answered|written back|gotten back)|ghost/],
  [["IN_CONVERSATION"], /in conversation|talking to|talks with/],
  [["COMMITTED"], /\bcommit|said yes|signed on|confirmed|sponsoring us|sponsors? (?:we have|so far|this (?:year|season)|for this (?:year|season))|our sponsors\b|current sponsors|on board\b|closed (?:deals?|won)/],
  [["DECLINED"], /\bdeclin|said no|turned (?:us )?down|rejected/],
  [["REPLIED", "IN_CONVERSATION"], /\brepl(?:y|ied|ies)|respond|answered|wrote back|got back/],
  [["NOT_CONTACTED"], /not (?:yet )?contacted|never (?:been )?contacted|nobody has (?:contacted|emailed|reached)|haven'?t (?:contacted|emailed|reached)|new leads?|fresh leads?|untouched/],
  [["CONTACTED"], /\b(?:contacted|emailed|reached out|waiting on)\b/],
];

// "tell me about Voltline Motors", "how is Voltline doing", "what's going on with Acme".
const ABOUT = /(?:tell me about|what about|how is|how's|what's (?:up|going on) with|status of|show me|look up|open)\s+(?:the\s+)?(.+?)(?:\s+doing)?[?.!]*$/i;

// "what should I say to Voltline Motors next", "how do I follow up with Acme", "next step for Acme".
const SAY_TO = /(?:(?:say|send|write|email) to|follow(?:-| )?up with|next (?:steps?|move) (?:for|with)|reach out to|get back to)\s+(?:the\s+)?(.+?)(?:\s+next)?[?.!]*$/i;

// Money, amounts and other things no outreach log records.
const MONEY = /\$|\b(?:money|dollars?|bucks|amounts?|how much|budget|funds?|funding|fundrais\w*|raised|donat\w*|paid|pay(?:s|ing)?|revenue|cash|grants?|cheques?|checks?|invoices?|worth|value of)\b/;
// Off topic: things a sponsor pipeline has nothing to say about.
const OFF_TOPIC = /\b(?:weather|joke|recipe|poem|song|stock price|sports? scores?|news|translate|homework|essay)\b/;

// "what does Riley have", "Jordan's claims", "what is Riley working on", "companies Riley holds".
const PERSON_ASKED = [
  /\bwhat (?:does|is|has) ([a-z][a-z'-]+)(?: [a-z][a-z'-]+)? (?:have|hold|got|claimed|working on)\b/,
  /\b([a-z][a-z'-]+)'s (?:claims|companies|leads|list|sponsors)\b/,
  /\b(?:companies|claims|leads) ([a-z][a-z'-]+) (?:has|holds|claimed|is working on)\b/,
  /\b(?:held|claimed) by ([a-z][a-z'-]+)\b/,
];
// Words that look like a name in those patterns but are not one.
const NOT_A_NAME = new Set(["i", "we", "my", "me", "our", "it", "this", "that", "everyone", "someone", "nobody", "anyone", "coppice", "the", "a", "who"]);

const suffix = /\s+(?:inc|llc|ltd|co|corp|corporation|company|group)\.?$/;
const bare = (name: string) => name.toLowerCase().replace(suffix, "").trim();

// The company the question names: the longest full name in it, else a distinctive first word that
// only one company name starts with ("voltline" for Voltline Motors). Two companies that share a
// first word ("Brightcell") stay a name to look up, which lists both.
function namedCompany(q: string, companies: readonly { id: string; name: string }[]): { name: string } | null {
  const full = companies
    .filter((c) => c.name.length >= 3 && (q.includes(c.name.toLowerCase()) || q.includes(bare(c.name))))
    .sort((x, y) => y.name.length - x.name.length)[0];
  if (full) return { name: q.includes(full.name.toLowerCase()) ? full.name : bare(full.name) };
  for (const word of q.match(/[a-z][a-z0-9&'-]{4,}/g) ?? []) {
    const starts = companies.filter((c) => c.name.toLowerCase().split(/\s+/)[0] === word);
    if (starts.length >= 1) return { name: starts.length === 1 ? starts[0].name : word };
  }
  return null;
}

export function scriptedCopilot(input: CopilotScriptInput): CopilotIntent {
  const q = input.question.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
  const companies = input.companies ?? [];
  const people = input.people ?? [];

  // Nothing in an outreach log says how much anyone gave.
  if (MONEY.test(q)) return intent({ view: "none", reply: CANT_ANSWER_MONEY });
  if (OFF_TOPIC.test(q)) return intent({ view: "none", reply: CANT_ANSWER_OTHER });

  // A company the conversation just showed, or any company in the workspace, by name.
  const named = input.shown.find((s) => s.name.length >= 3 && q.includes(s.name.toLowerCase()));
  const anyNamed = named ? null : namedCompany(q, companies);

  // Templates and reply rates: the numbers, even when phrased as "what".
  if (/\btemplates?\b/.test(q) && /\b(?:best|work|worked|working|win|replies|reply|rate|perform|effective|good|strongest)\b/.test(q)) return intent({ view: "stats" });

  // How many companies are at each stage.
  if (asksStageCounts(q)) return intent({ view: "stages" });

  // How something works: the guide.
  if (/^(?:how|what|why|can|when|where|who can|is it)\b/.test(q) && !/^(?:how many|what companies|which|who)\b/.test(q) && !/^what (?:does|is|has) [a-z]+ (?:have|hold|got)/.test(q) && !named && !anyNamed) {
    const topics = GUIDE_WORDS.filter(([id, words]) => input.guideIds.includes(id) && words.test(q)).map(([id]) => id).slice(0, 2);
    if (topics.length > 0 && !/\b(?:expir|run(?:ning)? out|ending|end soon|lapse)/.test(q)) return intent({ view: "guide", reply: "Here is what the guide says about that.", guideTopics: topics });
  }

  // Ask the demo to change something and it says so (lib/copilot/intent.ts answerChange opens the company
  // when the question names one), never a list that reads as if it had been done.
  if (isChangeRequest(q)) return intent({ view: "none", reply: CANT_CHANGE });

  // Who is due a follow-up this week is a list, where "today" is a plan (below).
  if (/\bfollow(?:-| )?ups?\b/.test(q) && /\b(?:this week|due)\b/.test(q) && !named && !anyNamed) {
    return intent({ view: "companies", filter: { ...DEFAULT_FILTER, due: /overdue/.test(q) ? "overdue" : "due_this_week" } });
  }

  // What to do now: a plan for a stretch of time. "Who should I email today" is the same question.
  if (
    /\bplan\b|minutes|an hour|what should (?:i|we) do|what (?:do|can) i do|where (?:do|should) i start|what to do|who should (?:i|we) (?:email|contact|call|message|reach|follow|write|ping|chase)|(?:do|tackle|work on) (?:first|next|today)|to-?do|my day\b/.test(q)
  ) {
    const digits = q.match(/\b(\d{1,3})\s*(?:min|minutes)\b/)?.[1];
    const minutes = /an hour/.test(q) ? 60 : digits ? Number(digits) : PLAN_MINUTES.fallback;
    return intent({ view: "plan", minutes });
  }

  // The numbers.
  if (/reply rates?|stats\b|statistics|numbers|how are (?:we|our templates) doing|which template/.test(q)) return intent({ view: "stats" });

  // One teammate's companies.
  for (const pattern of PERSON_ASKED) {
    const who = q.match(pattern)?.[1]?.replace(/'s$/, "");
    if (!who || NOT_A_NAME.has(who)) continue;
    const person = people.find((p) => p.name.toLowerCase().split(/\s+/).includes(who));
    if (!person) {
      return intent({ view: "none", reply: "Nobody by that name is in this workspace. Ask what a teammate holds by their first name." });
    }
    const first = person.name.split(/\s+/)[0];
    return intent({ view: "companies", filter: { ...DEFAULT_FILTER, heldBy: first } });
  }

  // One company.
  if (named) return intent({ view: "company", company: { id: named.id, name: null } });
  if (anyNamed) return intent({ view: "company", company: { id: null, name: anyNamed.name } });
  const about = (input.question.trim().match(SAY_TO) ?? input.question.trim().match(ABOUT))?.[1]?.trim();
  if (about && !/\b(?:overdue|claims?|companies|sponsors|leads|stats|plan|replies|everything|everyone|all)\b/i.test(about)) return intent({ view: "company", company: { id: null, name: about } });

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
  } else if (/this week|due soon|coming up|upcoming/.test(q) && !/\b(?:claims?|expir)/.test(q)) {
    filter.due = "due_this_week";
    matched = true;
  } else if (/\bno (?:follow-?ups?|(?:follow-?up )?dates?|next step)\b|without (?:a |any )?(?:follow-?ups?|(?:follow-?up )?dates?)|nothing (?:scheduled|planned)|(?:aren'?t|not) scheduled/.test(q)) {
    filter.due = "no_date";
    matched = true;
  }
  if (/\b(?:expir\w*|run(?:ning)? out|ending|end soon|ends soon|about to end|lapse\w*)\b/.test(q) && /\bclaims?|hold|held\b/.test(q)) {
    filter.claim = "ending";
    matched = true;
  } else if (/\bmy (?:claims|companies|leads|list)|\bi (?:hold|claimed|have claimed)|\bmine\b|what do i (?:have|hold)/.test(q)) {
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
  // Replies and commitments read best newest first; overdue lists stay most overdue first.
  const closedOrAnswered = filter.stages.length > 0 && filter.stages.every((s) => s === "REPLIED" || s === "IN_CONVERSATION" || s === "COMMITTED" || s === "DECLINED");
  if ((/recent|lately|this month|last week|this week/.test(q) || closedOrAnswered) && filter.due === "any") filter.sort = "recently_contacted";
  if (/alphabetical|by name|a to z/.test(q)) filter.sort = "name";
  // A plain request for the whole list ("show all companies", "list our leads") is a list too.
  if (matched || /\b(?:show|list)(?: me)?(?: all| every| the| our)* (?:companies|sponsors|leads|pipeline|board)\b|^(?:all|every) (?:companies|sponsors|leads)\b/.test(q)) return intent({ view: "companies", filter });

  return intent({ view: "none", reply: CANT_ANSWER_OTHER });
}
