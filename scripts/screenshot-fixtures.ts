// Stored rows for the three README screenshots that show AI results: a finished Prospect Scout run,
// this week's Monday brief, and a company brief with every section. They are written straight
// into the local demo workspace, the way a finished AI call would have left them, so the pictures
// need no provider and no stand-in server. Every company, page and sentence here is made up, and
// every address is on example.com or example.org, domains reserved for examples.
//
// Each row has a fixed id starting with "shot-", so removeFixtures can find and delete exactly these
// rows, even after a run that crashed halfway. Only scripts/screenshots.ts imports this file, after
// its local-only checks have passed.

import type { Membership } from "@/lib/authz";
import { dbNow, dbToday } from "@/lib/claims";
import { datesOf } from "@/lib/workspace-row";
import { withTenant } from "@/lib/db";
import { domainKey, nameKey } from "@/lib/duplicates";
import { filterNarrative } from "@/lib/scorecard/explain";
import { countFacts, readWeeklyCounts, verdictFacts } from "@/lib/weekly-brief/facts";
import { WEEKLY_PROMPT_EXAMPLES } from "@/lib/weekly-brief/prompt";
import { weekRanges, weekStartOf } from "@/lib/weekly-brief/week";

export const FIXTURE_PREFIX = "shot-";
// The company the brief is about: free to claim in the demo seed, so the owner sees the AI tools on it.
export const BRIEF_COMPANY_NAME = "Copperleaf Energy";

const SCOUT_PAGES = [
  {
    id: "shot-src-expo",
    label: "Riverbend Engineering Expo sponsors",
    url: "https://expo.example.org/sponsors",
    lane: "PEER_SPONSORS" as const,
    text: "Thank you to this year's sponsors. Harrowgate Instruments funded the student design track. Bellwether Robotics Supply donated motor kits for every team. Saltmarsh Analytics hosted the judges' dinner.",
  },
  {
    id: "shot-src-county",
    label: "Riverbend County major employers",
    url: "https://county.example.org/employers",
    lane: "LOCAL_EMPLOYERS" as const,
    text: "Major employers in the county include Northfield Tool and Die, which runs a summer internship for engineering students, and Ashby Lane Logistics, which opened a new depot this spring.",
  },
];

const CANDIDATES = [
  { name: "Harrowgate Instruments", website: "harrowgate.example.com", page: 1, quote: "Harrowgate Instruments funded the student design track." },
  { name: "Bellwether Robotics Supply", website: "bellwether.example.com", page: 1, quote: "Bellwether Robotics Supply donated motor kits for every team." },
  { name: "Saltmarsh Analytics", website: null, page: 1, quote: "Saltmarsh Analytics hosted the judges' dinner." },
  {
    name: "Northfield Tool and Die",
    website: "northfield.example.com",
    page: 2,
    quote: "Northfield Tool and Die, which runs a summer internship for engineering students",
  },
  { name: "Ashby Lane Logistics", website: null, page: 2, quote: "Ashby Lane Logistics, which opened a new depot this spring." },
];

const TIER_FACT = "Gold sponsors give $1,500 and get their logo on the robot and a table at the spring showcase.";

const BRIEF_PAGE_TEXT = [
  "Copperleaf Energy in the community.",
  "Our Community Fund gives up to $2,000 to student groups working on clean energy or engineering.",
  "Applications for the spring round close on March 1.",
  "Our engineers mentor two robotics teams at Riverbend University every year.",
  "Copperleaf alumni from Riverbend run our campus ambassador program.",
  "We only fund registered student organizations with a faculty advisor.",
  "This spring we are opening a battery test lab in Riverbend with 40 new engineering roles.",
  "We support student events that bring hands-on engineering to the community.",
].join(" ");

// Writes every fixture. `owner` is the demo workspace's owner, who is shown as having run them.
export async function addFixtures(owner: Membership): Promise<void> {
  const now = await dbNow();
  const { workspaceId } = owner;

  await withTenant(owner, async (tx) => {
    // Prospect Scout: two approved Scout pages and one finished run that read both.
    for (const page of SCOUT_PAGES) {
      await tx.researchSource.create({ data: { id: page.id, workspaceId, url: page.url, label: page.label, addedById: owner.userId, scoutLane: page.lane } });
    }
    await tx.prospectRun.create({
      data: {
        id: "shot-run",
        workspaceId,
        createdById: owner.userId,
        status: "READY",
        model: null,
        summary: { pagesRead: 2, found: 7, kept: 5, alreadyInWorkspace: 1, archivedInWorkspace: 0, alreadySuggested: 0, maybePerson: 1, dropped: 0 },
      },
    });
    for (const [index, page] of SCOUT_PAGES.entries()) {
      await tx.prospectRunPage.create({
        data: { id: `shot-runpage-${index + 1}`, workspaceId, runId: "shot-run", position: index + 1, lane: page.lane, label: page.label, url: page.url, finalUrl: page.url, fetchedAt: now, text: page.text },
      });
    }
    for (const [index, c] of CANDIDATES.entries()) {
      const lane = SCOUT_PAGES[c.page - 1].lane;
      await tx.prospectCandidate.create({
        data: { id: `shot-prospect-${index + 1}`, workspaceId, runId: "shot-run", page: c.page, name: c.name, nameKey: nameKey(c.name), website: c.website, domainKey: domainKey(c.website), lane, quote: c.quote },
      });
    }

    // A company brief with every section. The suggested ask quotes a verified tier fact, so that fact is written too.
    const company = await tx.company.findFirstOrThrow({ where: { workspaceId, name: BRIEF_COMPANY_NAME }, select: { id: true, website: true } });
    const pageUrl = `https://${domainKey(company.website) ?? "copperleaf.example.com"}/community`;
    await tx.researchSource.create({ data: { id: "shot-src-brief", workspaceId, url: pageUrl, label: "Copperleaf community page", addedById: owner.userId } });
    await tx.factSheetItem.create({ data: { id: "shot-fact-gold", workspaceId, source: "MANUAL", text: TIER_FACT, verifiedAt: now, verifiedById: owner.userId, createdById: owner.userId } });
    await tx.companyBrief.create({
      data: {
        id: "shot-brief",
        workspaceId,
        companyId: company.id,
        createdById: owner.userId,
        status: "READY",
        model: null,
        brief: {
          items: [
            {
              id: "i1",
              door: "GIVING",
              title: "Community Fund",
              detail: "Gives student groups up to $2,000 for clean energy or engineering work. The spring round closes March 1.",
              deadline: "March 1",
              page: 1,
              quote: "Our Community Fund gives up to $2,000 to student groups working on clean energy or engineering.",
            },
          ],
          ties: [
            { id: "t1", title: "Robotics mentors", detail: "Their engineers already mentor two robotics teams here.", page: 1, quote: "Our engineers mentor two robotics teams at Riverbend University every year." },
            { id: "t2", title: "Campus ambassadors", detail: "Alumni from Riverbend run their ambassador program.", page: 1, quote: "Copperleaf alumni from Riverbend run our campus ambassador program." },
          ],
          flags: [{ id: "r1", kind: "ELIGIBILITY", title: "Registered groups with an advisor only", page: 1, quote: "We only fund registered student organizations with a faculty advisor." }],
          hook: { id: "h1", line: "They are opening a battery test lab in Riverbend with 40 new engineering roles.", page: 1, quote: "This spring we are opening a battery test lab in Riverbend with 40 new engineering roles." },
          ask: {
            id: "a1",
            factId: "shot-fact-gold",
            factText: TIER_FACT,
            reason: "They support student events that bring hands-on engineering to the community.",
            page: 1,
            quote: "We support student events that bring hands-on engineering to the community.",
          },
        },
      },
    });
    await tx.companyBriefPage.create({ data: { id: "shot-briefpage", workspaceId, briefId: "shot-brief", position: 1, url: pageUrl, finalUrl: pageUrl, fetchedAt: now, text: BRIEF_PAGE_TEXT } });
  });

  // The Monday brief: the week's numbers counted by the app's own code, and the words of the
  // prompt's own example sentences, put through the same checks a model's reply goes through.
  const today = await dbToday(workspaceId);
  const dates = await datesOf(workspaceId);
  const weekStart = weekStartOf(today);
  const counts = await readWeeklyCounts(owner, weekStart, weekRanges(weekStart, dates), { now, todayStart: dates.localMidnight(today) });
  const verdict = await verdictFacts(owner);
  const table = { facts: [...countFacts(counts), ...verdict.facts], names: verdict.names };
  const lead = <T extends { text: string | null }>(segments: T[]) => segments.map((s, i) => (i === 0 && s.text !== null ? { ...s, text: ` ${s.text}` } : s));
  const reply = {
    paragraphs: [
      { segments: [...WEEKLY_PROMPT_EXAMPLES.lastWeek, ...lead(WEEKLY_PROMPT_EXAMPLES.answers)] },
      { segments: [...WEEKLY_PROMPT_EXAMPLES.coming, ...lead(WEEKLY_PROMPT_EXAMPLES.claims)] },
    ],
  };
  const filtered = filterNarrative(reply, table, { verdictSentence: false });
  if (!filtered.ok) throw new Error("The Monday brief fixture did not pass the app's own checks.");
  await withTenant(owner, async (tx) => {
    // One brief per workspace per week: a brief this local workspace already had for this week is replaced.
    await tx.weeklyBrief.deleteMany({ where: { workspaceId, weekStart } });
    await tx.weeklyBrief.create({
      data: {
        id: "shot-weekly",
        workspaceId,
        weekStart,
        status: "READY",
        facts: { counts, facts: table.facts, names: table.names },
        paragraphs: filtered.paragraphs,
        droppedSentences: filtered.dropped,
        model: null,
        attempts: 1,
        startedById: owner.userId,
        startedAt: now,
        writtenAt: now,
      },
    });
  });
}

// Deletes every fixture row in the demo workspace, children before parents. Safe to run when none exist.
export async function removeFixtures(owner: Membership): Promise<void> {
  const { workspaceId } = owner;
  const ours = { workspaceId, id: { startsWith: FIXTURE_PREFIX } };
  await withTenant(owner, async (tx) => {
    await tx.weeklyBrief.deleteMany({ where: ours });
    await tx.companyBriefPage.deleteMany({ where: ours });
    await tx.companyBrief.deleteMany({ where: ours });
    await tx.factSheetItem.deleteMany({ where: ours });
    await tx.prospectCandidate.deleteMany({ where: ours });
    await tx.prospectRunPage.deleteMany({ where: ours });
    await tx.prospectRun.deleteMany({ where: ours });
    await tx.researchSource.deleteMany({ where: ours });
  });
}
