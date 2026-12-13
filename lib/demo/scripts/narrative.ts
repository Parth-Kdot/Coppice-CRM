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

// "Explain these numbers": each of the two templates with the most sends and its reply rate (or what
// it still needs to be rated), the verdict, then what is still moving under the numbers.
export function scriptedScorecard(table: FactTable): ScorecardReply {
  const templates = Object.keys(table.names).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))).slice(0, 2);
  const about = templates.map((t): Piece[] =>
    value(table, `${t}.rate`) !== undefined
      ? [f(`${t}.name`), " got a reply rate of ", f(`${t}.rate`), " across ", f(`${t}.counted`), " counted sends."]
      : [f(`${t}.name`), " has ", f(`${t}.sent`), " sends so far, and a template needs ", f("rule.minSends"), " counted sends before it is rated."],
  );
  if (value(table, "noTemplate.sent") !== 0) about.push(["Sends logged with no template add ", f("noTemplate.sent"), " to the total."]);

  const early = value(table, "verdict.best") === TOO_EARLY;
  const verdict: Piece[][] = early
    ? [
        ["For now the verdict is ", f("verdict.best"), ", because the likely ranges still overlap."],
        ["A send counts once it is ", f("rule.maturityDays"), " days old, so keep logging replies as they come in."],
      ]
    : [
        ["The verdict on the page names ", f("verdict.best"), ", and its likely range sits apart from the others in use."],
        ["Templates that are rated so far: ", f("verdict.rated"), "."],
      ];

  const moving: Piece[][] = [];
  if (count(table, "gaps.maturing") > 0) moving.push(["Still too young to count: ", f("gaps.maturing"), " sends, so these rates will move as they age."]);
  if (count(table, "gaps.repliedUnmarked") > 0) {
    moving.push(["Companies that replied with no reply marked on a send: ", f("gaps.repliedUnmarked"), ". Marking those replies keeps the rates honest."]);
  }
  if (moving.length === 0) moving.push(["Every send that is old enough is already counted, and ", f("gaps.noTemplate"), " sends were logged with no template."]);
  return build(table, [about, verdict, moving]);
}

// The Monday brief: last week's work, then what is waiting this week, then the claims that end.
export function scriptedWeeklyBrief(table: FactTable): ScorecardReply {
  const lastWeek: Piece[][] =
    count(table, "last.outreach") > 0
      ? [
          ["Last week the team logged ", f("last.outreach"), " outreach entries to ", f("last.companies"), " companies (", f("trend.outreach"), ")."],
          ["Companies that answered: ", f("last.answers"), ", with ", f("last.committed"), " moving to Committed."],
        ]
      : [["Nobody logged outreach last week, and ", f("now.open"), " companies are still open."]];

  const thisWeek: Piece[][] = [];
  if (count(table, "now.overdue") > 0) thisWeek.push(["Start with the ", f("now.overdue"), " follow-ups that are overdue."]);
  if (count(table, "now.dueThisWeek") > 0) thisWeek.push(["Then clear the ", f("now.dueThisWeek"), " that come due by ", f("week.end"), "."]);
  if (count(table, "now.freshLeads") > 0) thisWeek.push(["When those are done, ", f("now.freshLeads"), " companies nobody has contacted yet are waiting for a first email."]);
  if (thisWeek.length === 0) thisWeek.push(["Nothing is overdue, and ", f("now.open"), " companies are open for the week of ", f("week.start"), "."]);

  const claims: Piece[][] = [];
  if (count(table, "now.claimsEnding") > 0) claims.push(["Claims ending by ", f("week.end"), ": ", f("now.claimsEnding"), ". Your own show up in the list on this card."]);
  if (value(table, "verdict.best") !== undefined && value(table, "verdict.best") !== TOO_EARLY) claims.push(["On the stats page, the verdict names ", f("verdict.best"), "."]);
  return build(table, [lastWeek, thisWeek, claims]);
}
