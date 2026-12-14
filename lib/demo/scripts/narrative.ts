import { TOO_EARLY, type FactTable } from "@/lib/scorecard/facts";
import { SCORECARD_MAX_PARAGRAPHS, SCORECARD_MAX_SEGMENTS, type ScorecardReply } from "@/lib/validation";

// The try-it workspace's "Explain these numbers" and Monday brief (lib/demo/scripted-ai.ts). Pure:
// the reply is written around the keys of the very fact table the call was made with, so every
// number on screen is a chip of the real stats, and it passes filterNarrative
// (lib/scorecard/explain.ts) like a model's reply. The words hold no digit, number word or ranking
// word (best, more, higher ...), which the checks would leave out.

type Segment = ScorecardReply["paragraphs"][number]["segments"][number];
// One sentence: words and fact keys, in order. A key is written as { fact }.
type Piece = string | { fact: string };

const toSegments = (pieces: Piece[]): Segment[] =>
  pieces.map((p) => (typeof p === "string" ? { text: p, fact: null } : { text: null, fact: p.fact }));

// Sentences into paragraphs (each a list of sentences), skipping a sentence that names a fact the
// table lacks, and keeping each paragraph within the schema's segment limit.
function build(table: FactTable, paragraphs: Piece[][][]): ScorecardReply {
  const keys = new Set(table.facts.map((f) => f.key));
  const out: ScorecardReply["paragraphs"] = [];
  for (const sentences of paragraphs) {
    const segments: Segment[] = [];
    for (const sentence of sentences) {
      if (!sentence.every((p) => typeof p === "string" || keys.has(p.fact))) continue;
      const next = toSegments(sentence);
      if (segments.length + next.length > SCORECARD_MAX_SEGMENTS) break;
      // A space between sentences, inside words (a segment of spaces alone is refused): at the
      // start of the next sentence's words, or the end of the last one's.
      const last = segments[segments.length - 1];
      if (last && next[0].text !== null) next[0] = { ...next[0], text: ` ${next[0].text}` };
      else if (last?.text) last.text = `${last.text} `;
      segments.push(...next);
    }
    if (segments.length > 0 && segments.some((s) => s.text?.trim())) out.push({ segments });
    if (out.length === SCORECARD_MAX_PARAGRAPHS) break;
  }
  return { paragraphs: out };
}

const value = (table: FactTable, key: string) => table.facts.find((f) => f.key === key)?.value;
const count = (table: FactTable, key: string) => {
  const v = value(table, key);
  return typeof v === "number" ? v : 0;
};
const f = (fact: string) => ({ fact });

// "Explain these numbers": the template to build on with its own rate and sends, how the
// other rated templates in use compare, then what to try next (or, when it is too early to name a
// template, what each has so far and what the rating waits for), and what is still moving.
export function scriptedScorecard(table: FactTable): ScorecardReply {
  const templates = Object.keys(table.names).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const named = value(table, "verdict.best");
  const early = named === TOO_EARLY || named === undefined;
  const winner = early ? undefined : templates.find((t) => value(table, `${t}.name`) === named);
  const rated = templates.filter((t) => t !== winner && value(table, `${t}.rate`) !== undefined && value(table, `${t}.inUse`) !== "retired");

  const lead: Piece[][] = [];
  const others: Piece[][] = [];
  const next: Piece[][] = [];
  if (winner && value(table, `${winner}.rate`) !== undefined) {
    lead.push([f("verdict.best"), " is the template to build on: ", f(`${winner}.rate`), " of ", f(`${winner}.counted`), " sends got a reply."]);
    for (const t of rated.slice(0, 2)) others.push([f(`${t}.name`), " got a reply on ", f(`${t}.rate`), " of ", f(`${t}.counted`), " sends."]);
    next.push(["To try next, carry what ", f("verdict.best"), " does into your cold emails: name where you met or what they care about in the opening line."]);
    next.push(["Then try a change in the Template Lab while keeping the rest of the email as it was, so you can tell what moved the rate."]);
  } else {
    for (const t of templates.slice(0, 2)) {
      lead.push(
        value(table, `${t}.rate`) !== undefined
          ? [f(`${t}.name`), " got a reply rate of ", f(`${t}.rate`), " across ", f(`${t}.counted`), " counted sends."]
          : [f(`${t}.name`), " has ", f(`${t}.sent`), " sends so far, and a template needs ", f("rule.minSends"), " counted sends before it is rated."],
      );
    }
    next.push(["For now the verdict is ", f("verdict.best"), ", because the likely ranges still overlap."]);
    next.push(["A send counts once it is ", f("rule.maturityDays"), " days old, so keep logging replies as they come in."]);
  }

  const moving: Piece[][] = [];
  if (count(table, "gaps.maturing") > 0) moving.push(["These rates will still move: ", f("gaps.maturing"), " recent sends aren't counted yet."]);
  if (count(table, "gaps.repliedUnmarked") > 0) {
    moving.push(["Companies that replied with no reply marked on a send: ", f("gaps.repliedUnmarked"), ". Marking those replies keeps the rates honest."]);
  }
  // Three paragraphs at most (each has a cap on chips, so the comparison gets its own): the gaps go
  // with the advice.
  return build(table, [lead, others, [...next, ...moving]]);
}

// The Monday brief: last week's work, then what is waiting this week, then the claims that end.
export function scriptedWeeklyBrief(table: FactTable): ScorecardReply {
  const lastWeek: Piece[][] =
    count(table, "last.outreach") > 0
      ? [
          ["Last week the team logged ", f("last.outreach"), " outreach entries to ", f("last.companies"), " companies (", f("trend.outreach"), ")."],
          count(table, "last.committed") > 0
            ? ["Companies that answered: ", f("last.answers"), ", and ", f("last.committed"), " moved to Committed."]
            : ["Companies that answered: ", f("last.answers"), "."],
        ]
      : [["Nobody logged outreach last week, and ", f("now.open"), " companies are still open."]];

  const thisWeek: Piece[][] = [];
  if (count(table, "now.overdue") > 0) thisWeek.push(["Start with the ", f("now.overdue"), " follow-ups that are overdue."]);
  if (count(table, "now.dueThisWeek") > 0) thisWeek.push(["Then clear the ", f("now.dueThisWeek"), " that come due by ", f("week.end"), "."]);
  if (count(table, "now.freshLeads") > 0) thisWeek.push(["When those are done, ", f("now.freshLeads"), " companies nobody has contacted yet are waiting for a first email."]);
  if (thisWeek.length === 0) thisWeek.push(["Nothing is overdue, and ", f("now.open"), " companies are open for the week of ", f("week.start"), "."]);

  const claims: Piece[][] = [];
  if (count(table, "now.claimsEnding") > 0) claims.push(["Claims ending by ", f("week.end"), ": ", f("now.claimsEnding"), ". Your own show up in the list on this card."]);
  if (value(table, "verdict.best") !== undefined && value(table, "verdict.best") !== TOO_EARLY) claims.push(["On the stats page, the template to build on is ", f("verdict.best"), "."]);
  return build(table, [lastWeek, thisWeek, claims]);
}
