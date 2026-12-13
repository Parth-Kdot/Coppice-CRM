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
  // One dot per company contacted; the first `filled` dots are the ones that committed.
  | { type: "dots"; count: number; filled: number; capped: boolean }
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
const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"] as const;
// More dots than this stop reading as companies and start reading as texture.
export const MAX_DOTS = 120;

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
  const month = team.busiestMonth ? monthName(team.busiestMonth.month) : null;
  const rate = story.replyRate === null ? 0 : pct(story.replyRate);

  const pages: RecapPage[] = [
    {
      key: "cover",
      kind: "cover",
      theme: "moss",
      kicker: "Your year in Coppice",
      value: year.label,
      word: true,
      line: `${plural(team.companiesContacted, "company", "companies")}, ${plural(team.outreachLogged, "outreach entry", "outreach entries")} and ${plural(team.companiesCommitted, "sponsor", "sponsors")} this year. Here is how this board got there.`,
    },
    {
      key: "contacted",
      kind: "figure",
      theme: "paper",
      kicker: "The team reached out",
      value: n(team.companiesContacted),
      line: `${team.companiesContacted === 1 ? "company" : "companies"} heard from this board this year.`,
      note: `${plural(team.outreachLogged, "outreach entry", "outreach entries")} from ${plural(story.people, "person", "people")}. Each dot is a company; the filled ones said yes.`,
      viz: { type: "dots", count: Math.min(team.companiesContacted, MAX_DOTS), filled: Math.min(team.companiesCommitted, team.companiesContacted, MAX_DOTS), capped: team.companiesContacted > MAX_DOTS },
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

  pages.push({
    key: "replies",
    kind: "figure",
    theme: "moss",
    kicker: "The replies",
    value: `${rate}%`,
    line: `of this year's outreach got a reply: ${plural(team.repliesMarked, "reply", "replies")} from ${plural(story.companiesReplied, "company", "companies")}.`,
    viz: { type: "ring", pct: rate },
  });

  if (team.longestThread) {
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
    const parts = story.channels.map((c) => ({ label: CHANNEL_LABELS[c.channel], value: c.count, pct: pct(c.count / team.outreachLogged) }));
    pages.push({
      key: "channels",
      kind: "figure",
      theme: "wash",
      kicker: "How it went out",
      value: CHANNEL_LABELS[lead.channel],
      word: true,
      line: `carried ${pct(lead.count / team.outreachLogged)}% of the outreach this year.`,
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
          line: `${team.bestTemplate.name} got a reply on ${pct(team.bestTemplate.rate)}% of its counted sends this year.`,
          note: `${plural(team.bestTemplate.replies, "reply", "replies")} from ${plural(team.bestTemplate.counted, "counted send", "counted sends")}.`,
        }
      : {
          key: "template",
          kind: "figure",
          theme: "ink",
          kicker: "The best template",
          value: "Too early",
          word: true,
          line: "to say which template is best this year. Stats names one once the numbers can tell them apart.",
        },
  );

  pages.push({
    key: "wins",
    kind: "figure",
    theme: "rust",
    kicker: "The ones that said yes",
    value: n(team.companiesCommitted),
    line:
      team.companiesCommitted > 0
        ? `${team.companiesCommitted === 1 ? "company" : "companies"} moved to Committed this year.`
        : "companies moved to Committed this year. The open conversations are where next year's yes comes from.",
    viz: story.wins.length > 0 ? { type: "names", names: story.wins.map((w) => w.name), more: Math.max(0, team.companiesCommitted - story.wins.length) } : undefined,
  });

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
    viz: {
      type: "tiles",
      tiles: [
        { label: you.repliesOnYours === 1 ? "reply on yours" : "replies on yours", value: n(you.repliesOnYours) },
        { label: "you moved to Committed", value: n(you.committed) },
        { label: you.holding === 1 ? "company yours right now" : "companies yours right now", value: n(you.holding) },
      ],
    },
  });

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

  pages.push({
    key: "close",
    kind: "close",
    theme: "moss",
    kicker: `Board of ${year.label}`,
    value: "That is the year",
    word: true,
    line: "Thank you for working the list. Everything the next board needs can be handed on below.",
    viz: {
      type: "tiles",
      tiles: [
        { label: team.companiesContacted === 1 ? "company" : "companies", value: n(team.companiesContacted) },
        { label: "outreach", value: n(team.outreachLogged) },
        { label: "reply rate", value: `${rate}%` },
        { label: "committed", value: n(team.companiesCommitted) },
        ...(month ? [{ label: "busiest month", value: month }] : []),
        ...(team.bestTemplate ? [{ label: "best template", value: team.bestTemplate.name }] : []),
      ],
    },
  });
  return pages;
}
