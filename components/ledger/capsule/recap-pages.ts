import type { Recap } from "@/lib/capsule";
import { CHANNEL_LABELS } from "@/lib/channels";
import { monthName, plural, spanWords } from "./format";

// The pages of "Your year in Coppice", as plain data (components/ledger/capsule/recap-reader.tsx
// draws them). Each page is a story card: a colour, a kicker, one big figure or word, a line that
// says what it means, and most pages carry a small picture of the same numbers (a dot per company,
// a bar per month, a ring, a short list). A page whose figure the year doesn't have is left out
// rather than shown empty, and a year with nothing logged is one page that says so.

export type RecapTheme = "moss" | "paper" | "ink" | "rust" | "gold" | "wash";

export type RecapViz =
  // Where the companies went, a step at a time: each step a bar as long as its share of the first.
  | { type: "steps"; steps: { label: string; value: number }[] }
  // A bar per month, July first; `peak` marks the busiest.
  | { type: "bars"; bars: { label: string; value: number; peak: boolean }[] }
  // A ring filled to `pct` (0 to 100).
  | { type: "ring"; pct: number }
  // A short ranked list of names with a number each.
  | { type: "list"; items: { label: string; value: string }[] }
  // One bar split into parts, each with its share in whole percent.
  | { type: "split"; parts: { label: string; value: number; pct: number }[] }
  // Names set like a roll of honour, and how many more there were.
  | { type: "names"; names: string[]; more: number }
  // Small labelled numbers in a grid.
  | { type: "tiles"; tiles: { label: string; value: string }[] };

export type RecapPage = {
  key: string;
  // cover and close have a stamp; the rest are one figure.
  kind: "cover" | "figure" | "close" | "empty";
  theme: RecapTheme;
  kicker: string;
  // The big serif number or word.
  value: string;
  // True when value is a word or a short phrase, set smaller than a number.
  word?: boolean;
  line: string;
  // A smaller second line under the picture.
  note?: string;
  viz?: RecapViz;
};

const n = (x: number) => x.toLocaleString("en-US");
const pct = (x: number) => Math.round(x * 100);
// Whole percents for the parts of one total that add to 100: each is rounded down, and the points left
// over go to the parts that lost the most.
export function wholeShares(counts: number[]): number[] {
  const total = counts.reduce((sum, c) => sum + c, 0);
  if (total === 0) return counts.map(() => 0);
  const shares = counts.map((c) => Math.floor((c * 100) / total));
  const left = 100 - shares.reduce((sum, s) => sum + s, 0);
  const lost = counts.map((c, i) => ({ i, rest: (c * 100) % total })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of lost.slice(0, left)) shares[i] += 1;
  return shares;
}
const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"] as const;
// Below this many outreach entries the year is too thin for a dozen story cards ("1 company,
// 0% replied" reads as a judgement, not a story): the recap is one page that says it fills in.
export const RECAP_MIN_ENTRIES = 20;
// A thread this short is not a story.
const MIN_THREAD = 3;

// Whether the year has enough logged to tell as a story. The hero uses it too.
export const recapReady = (recap: Recap) => !recap.empty && recap.team.outreachLogged >= RECAP_MIN_ENTRIES;

// The reply rate as a whole percent, or null when there is nothing to show (no companies, or none replied).
export const replyPct = (recap: Recap): number | null => (recap.story.replyRate === null || recap.story.companiesReplied === 0 ? null : pct(recap.story.replyRate));

export function recapPages(recap: Recap): RecapPage[] {
  const { team, you, year, story } = recap;
  if (recap.empty) {
    return [
      {
        key: "empty",
        kind: "empty",
        theme: "paper",
        kicker: `Board of ${year.label}`,
        value: "Nothing yet",
        word: true,
        line: "There is nothing to look back on yet. Log some outreach and this page fills in as the year goes.",
      },
    ];
  }
  if (!recapReady(recap)) {
    return [
      {
        key: "filling",
        kind: "empty",
        theme: "paper",
        kicker: `Board of ${year.label}`,
        value: "Your year fills in as you log",
        word: true,
        line: `${plural(team.outreachLogged, "outreach entry", "outreach entries")} so far. Once the team has logged ${RECAP_MIN_ENTRIES}, this turns into story cards about the year.`,
      },
    ];
  }
  const month = team.busiestMonth ? monthName(team.busiestMonth.month) : null;
  const rate = replyPct(recap);

  const pages: RecapPage[] = [
    {
      key: "cover",
      kind: "cover",
      theme: "moss",
      kicker: "Your year in Coppice",
      value: year.label,
      word: true,
      line: `${plural(team.companiesContacted, "company", "companies")} contacted, ${plural(team.outreachLogged, "outreach entry", "outreach entries")} and ${plural(team.companiesCommitted, "sponsor", "sponsors")} this year. Here is how this board got there.`,
    },
    {
      key: "contacted",
      kind: "figure",
      theme: "paper",
      kicker: "The team reached out",
      value: n(team.companiesContacted),
      line: `${team.companiesContacted === 1 ? "company" : "companies"} heard from this board this year.`,
      note: `${plural(team.outreachLogged, "outreach entry", "outreach entries")} from ${plural(story.people, "person", "people")}. A sponsorship takes many first emails: this is where they led.`,
      // Where the year's outreach led, step by step, so the sponsors read as what the reaching out
      // turned into rather than a share of dots left empty. A step with nobody in it is left out.
      viz: {
        type: "steps",
        steps: [
          { label: "Reached out to", value: team.companiesContacted },
          { label: "Wrote back", value: Math.min(story.companiesReplied, team.companiesContacted) },
          { label: "Became sponsors", value: Math.min(team.companiesCommitted, team.companiesContacted) },
        ].filter((step, i) => i === 0 || step.value > 0),
      },
    },
  ];

  if (team.busiestMonth && month) {
    const peak = team.busiestMonth.month;
    pages.push({
      key: "busiest",
      kind: "figure",
      theme: "ink",
      kicker: "The busiest month",
      value: month,
      word: true,
      line: `${plural(team.busiestMonth.count, "outreach entry", "outreach entries")} went out in ${month} this year, more than in any other month.`,
      note: story.busiestWeekday ? `Most of it went out on ${DAYS[story.busiestWeekday.day]}.` : undefined,
      viz: { type: "bars", bars: story.months.map((m) => ({ label: (monthName(m.month) ?? "").slice(0, 3), value: m.count, peak: m.month === peak })) },
    });
  }

  // Replies are companies: one marked a reply or moved to Replied (lib/capsule/recap.ts repliedCompanies).
  if (rate !== null) {
    pages.push({
      key: "replies",
      kind: "figure",
      theme: "moss",
      kicker: "The replies",
      value: `${rate}%`,
      line: `of the companies contacted this year replied: ${n(story.companiesReplied)} of ${n(team.companiesContacted)}.`,
      viz: { type: "ring", pct: rate },
    });
  }

  if (team.longestThread && team.longestThread.count >= MIN_THREAD) {
    pages.push({
      key: "longest",
      kind: "figure",
      theme: "paper",
      kicker: "The longest thread",
      value: n(team.longestThread.count),
      line: `${team.longestThread.name} got the most outreach this year: ${plural(team.longestThread.count, "entry", "entries")}.`,
      viz: story.topThreads.length > 1 ? { type: "list", items: story.topThreads.map((t) => ({ label: t.name, value: plural(t.count, "entry", "entries") })) } : undefined,
    });
  }

  if (team.fastestReply) {
    const { value, unit } = spanWords(team.fastestReply.ms);
    pages.push({
      key: "fastest",
      kind: "figure",
      theme: "gold",
      kicker: "The fastest reply",
      value: `${value} ${value === 1 ? unit : `${unit}s`}`,
      word: true,
      line: `after our outreach, ${team.fastestReply.name} moved to Replied. That was the fastest this year.`,
    });
  }

  const [lead] = story.channels;
  if (lead && team.outreachLogged > 0) {
    const shares = wholeShares(story.channels.map((c) => c.count));
    const parts = story.channels.map((c, i) => ({ label: CHANNEL_LABELS[c.channel], value: c.count, pct: shares[i] }));
    pages.push({
      key: "channels",
      kind: "figure",
      theme: "wash",
      kicker: "How it went out",
      value: CHANNEL_LABELS[lead.channel],
      word: true,
      line: `carried ${shares[0]}% of the outreach this year.`,
      note:
        story.aiDrafted > 0
          ? `${plural(story.aiDrafted, "entry", "entries")} started from an AI draft that an officer checked and sent.`
          : undefined,
      viz: parts.length > 1 ? { type: "split", parts } : undefined,
    });
  }

  pages.push(
    team.bestTemplate
      ? {
          key: "template",
          kind: "figure",
          theme: "ink",
          kicker: "The best template",
          value: `${pct(team.bestTemplate.rate)}%`,
          line: `${team.bestTemplate.name} got a reply on ${pct(team.bestTemplate.rate)}% of its counted sends this board year.`,
          // Stats counts every board year, so its rate for the same template can differ: say which is which.
          note: `${plural(team.bestTemplate.replies, "reply", "replies")} from ${plural(team.bestTemplate.counted, "counted send", "counted sends")} this board year. Stats shows all time, so its rate for this template can differ.`,
        }
      : {
          key: "template",
          kind: "figure",
          theme: "ink",
          kicker: "The best template",
          value: "Too early",
          word: true,
          line: "to say which template is best this board year. Stats names one once the numbers can tell them apart.",
        },
  );

  if (team.companiesCommitted > 0) {
    pages.push({
      key: "wins",
      kind: "figure",
      theme: "rust",
      kicker: "The ones that said yes",
      value: n(team.companiesCommitted),
      line: `${team.companiesCommitted === 1 ? "company" : "companies"} moved to Committed this year.`,
      viz: story.wins.length > 0 ? { type: "names", names: story.wins.map((w) => w.name), more: Math.max(0, team.companiesCommitted - story.wins.length) } : undefined,
    });
  }

  // Zero tiles say nothing; the person's page shows only what they have.
  const yourTiles = [
    { label: you.repliesOnYours === 1 ? "reply on yours" : "replies on yours", value: you.repliesOnYours },
    { label: "you moved to Committed", value: you.committed },
    { label: you.holding === 1 ? "company yours right now" : "companies yours right now", value: you.holding },
  ].filter((t) => t.value > 0);
  if (you.outreachLogged > 0) {
    pages.push({
      key: "you",
      kind: "figure",
      theme: "wash",
      kicker: "You",
      value: n(you.outreachLogged),
      line:
        story.yourShare !== null && you.outreachLogged > 0
          ? `${you.outreachLogged === 1 ? "outreach entry was" : "outreach entries were"} logged by you this year, ${pct(story.yourShare)}% of the team's.`
          : `${you.outreachLogged === 1 ? "outreach entry was" : "outreach entries were"} logged by you this year.`,
      viz: yourTiles.length > 0 ? { type: "tiles", tiles: yourTiles.map((t) => ({ label: t.label, value: n(t.value) })) } : undefined,
    });
  }

  if (story.open > 0) {
    pages.push({
      key: "next",
      kind: "figure",
      theme: "ink",
      kicker: "What the next board picks up",
      value: n(story.open),
      line:
        story.open === 1
          ? "conversation is still open right now. The handoff passes it on with your notes."
          : "conversations are still open right now. The handoff passes them on with your notes.",
    });
  }

  pages.push({
    key: "close",
    kind: "close",
    theme: "moss",
    kicker: `Board of ${year.label}`,
    value: "That’s your year",
    word: true,
    line: "Thank you for working the list. Everything the next board needs can be handed on below.",
    viz: {
      type: "tiles",
      tiles: [
        { label: team.companiesContacted === 1 ? "company" : "companies", value: n(team.companiesContacted) },
        { label: "outreach", value: n(team.outreachLogged) },
        ...(rate !== null ? [{ label: "reply rate", value: `${rate}%` }] : []),
        ...(team.companiesCommitted > 0 ? [{ label: "committed", value: n(team.companiesCommitted) }] : []),
        ...(month ? [{ label: "busiest month", value: month }] : []),
        ...(team.bestTemplate ? [{ label: "best template", value: team.bestTemplate.name }] : []),
      ],
    },
  });
  return pages;
}
