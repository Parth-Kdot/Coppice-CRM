import { CAPSULE_PRIVACY } from "@/lib/capsule/limits";
import { DEMO_LIMITS } from "@/lib/demo/limits";
import { WEEKLY_BRIEF_PRIVACY } from "@/lib/weekly-brief/privacy";

// Landing copy for Coppice. Items that are announced and not yet built are labeled "Coming next"
// or "Later" wherever they appear. Company and people names in the examples are made up.

export const NAV_LINKS = [
  { href: "#agents", label: "Your agents" },
  { href: "#app", label: "The app" },
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
];

export const HERO = {
  eyebrow: "New board, same roots.",
  headline: "Sponsorship outreach your club keeps when the board graduates.",
  subhead:
    "A free shared tracker for student clubs that ask companies for sponsorship. Claim a company before you email it, get the follow-up back on its date, and leave next year's board everything that was said.",
  micro: "Free, no credit card. The demo needs no sign-up.",
  tryDemo: "Try the demo workspace",
  // For a visitor who already opened a demo copy: their copy is still there.
  backToDemo: "Back to the demo",
  // Shown under the buttons when /try could not make a demo copy. Three different refusals: the
  // site-wide per-minute brake clears within a minute; a network's hourly allowance (shared by
  // everyone on the same wifi) and the site's hourly allowance only when that hour is up, so those
  // say how long. lib/demo/limits.ts has the numbers.
  demoBusy: {
    sitewide: "Lots of people are starting the demo right now. Try again in a minute, or watch the video.",
    network: (minutes: number | null) =>
      `Your network has started ${DEMO_LIMITS.perNetworkPerHour} demo copies in the last hour, the most one network can. You can start another ${waitWords(minutes)}. The video shows the same tour.`,
    sitewideHour: (minutes: number | null) =>
      `The demo has started ${DEMO_LIMITS.sitewidePerHour} copies for visitors in the last hour, the most it makes in an hour. You can start one ${waitWords(minutes)}. The video shows the same tour.`,
  },
};

function waitWords(minutes: number | null): string {
  return minutes === null ? "later this hour" : `in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export const PROBLEM = {
  headline: "Where the shared sponsor sheet breaks",
  subhead: "A sheet with an owner column works for the first few weeks. Once a third officer starts adding rows, this is what goes wrong.",
  closing: "You can import last year's sheet as it is, columns and all, and sort out the rest as you go.",
  fileName: "Sponsors 2025-26 (FINAL v3).xlsx",
  items: [
    {
      title: "Two officers pitch the same company",
      fix: "You claim a company before you can log outreach on it. Everyone else sees who holds it and until when.",
      note: "two owners, one lead",
      sheet: { row: 12, cells: ["Dunmore Engineering", "Maya", "Dev", "sent?"] },
    },
    {
      title: "Follow-ups slip",
      fix: "Each outreach entry carries a follow-up date, 7 days out unless you change it, and the home screen lists what has come due.",
      note: "row 84, still waiting on the 20th",
      sheet: { row: 84, cells: ["Calloway Foods", "Replied", "Oct 9", "answer?"] },
    },
    {
      title: "Nobody knows which pitch works",
      fix: "Every entry records its channel, date and sender, and Template stats shows the reply rate of each pitch.",
      note: "which email worked?",
      sheet: { row: 31, cells: ["Intro v1, v2, v3", "Replied?", "", "last edit Oct"] },
    },
    {
      title: "Duplicate rows",
      fix: "Look-alike names and websites are flagged and shown together, so you see both before anything is imported.",
      note: "same company, twice",
      sheet: { row: 140, cells: ["midland tool & die", "midlandtool.com", "see row 12?", "Sofia"] },
    },
    {
      title: "History leaves with the board",
      fix: "Notes, channels, dates and stage changes sit on each company, in a workspace that outlives its officers.",
      note: "ask Jake (Jake graduated)",
      sheet: { row: 57, cells: ["Hollis Machine", "Owner: Jake", "ask Jake", "?"] },
    },
  ],
};

export const SEASONS = {
  headline: "A year in Coppice, from import to handover",
  subhead: "You import last year's sheet once. After that, officers claim and log outreach each week, and in the summer the workspace passes to the next board.",
  steps: [
    {
      season: "Autumn",
      tab: "Import",
      title: "Import last year's sheet",
      who: "Owner or Officer",
      body: "Export your spreadsheet as a CSV and upload it, up to 2,000 rows. Point each column at the right field, then choose, group by group, whether to skip or import look-alike companies.",
      beats: ["Read 42 rows", "Map the columns", "Decide on look\u2011alikes"],
    },
    {
      season: "Winter",
      tab: "Claim",
      title: "Claim a company before you contact it",
      who: "Officer",
      body: "Press Claim on any company nobody else holds. It is yours for 14 days unless your chair changed that, and everyone else sees your name and the date the claim ends.",
      beats: ["Find a company nobody holds", "Press Claim", "A second officer is held off"],
    },
    {
      season: "Spring",
      tab: "Log and follow up",
      title: "Send from your inbox, then log it",
      who: "Officer",
      body: "Record the channel, a note and a follow-up date, which starts at 7 days out. Saving the entry renews your claim. On the follow-up date the company is back in your queue.",
      beats: ["Fill in the entry", "Save it to the log", "Follow up when it is due"],
    },
    {
      season: "Summer",
      tab: "Turnover",
      title: "The next board inherits the story",
      who: "Owner and Officer",
      body: "When officers graduate, the workspace stays. The incoming chair opens any company, reads every entry, note and stage change in order, claims it, and picks up from there.",
      beats: ["Close the board year", "Pass the chair on", "Leave the history in place"],
    },
  ],
  queue: {
    title: "This is the first page every officer opens",
    body: "The companies that are due, most overdue first. Made-up example companies.",
  },
  // The right page of the book, one pane per step. Autumn: the old sheet, its columns and a look-alike pair.
  sheet: {
    title: "Last year's sheet",
    headers: ["Company", "Contact", "Follow-up"],
    // What each header fills in the app, read out for screen readers beside the tick.
    mapped: ["Company name", "Contact name", "Notes"],
    rows: [
      ["Dunmore Engineering", "Dana", "Oct 9"],
      ["Calloway Foods", "Marcus", "Oct 12"],
      ["Harlan Credit Union", "Ines", "Nov 2"],
    ],
    more: "39 more rows",
  },
  lookalike: {
    title: "Same company?",
    rows: [
      { row: "Row 12", name: "Midland Tool and Die", pick: "Import" },
      { row: "Row 31", name: "midland tool & die", pick: "Skip" },
    ],
    choices: ["Import", "Skip"],
  },
  imported: { title: "Imported from the sheet", body: "Imported 41 of 42 rows. 1 look-alike skipped, nothing merged." },
  // Winter: the claim ticket for Dunmore Engineering, then the second officer's attempt.
  claim: {
    title: "Claim ticket",
    company: "Dunmore Engineering",
    free: "Not claimed.",
    mine: "You hold this until Nov 11.",
    button: "Claim",
    chip: "Yours until Nov 11",
    attempt: "Dev pressed Claim at 9:02",
    refusal: "Dev sees: Held by Maya until Nov 11",
  },
  // Spring: a fast log entry, the ledger row it becomes, and the company coming back on its date.
  log: {
    title: "New entry",
    channels: ["Email", "LinkedIn", "In person", "Other"],
    channelPicked: 0,
    note: "Sent the intro deck. Asked for a call.",
    followLabel: "Follow up on",
    follows: ["Nov 4, 7 days out"],
    followPicked: 0,
    save: "Log outreach",
    saved: "Logged.",
  },
  due: {
    title: "Back in the queue",
    company: "Dunmore Engineering",
    before: "Due Nov 4",
    after: "Due today",
    stageBefore: "Contacted",
    stageAfter: "Moved to Replied",
  },
  kept: "Kept on file",
  // Summer: the chair changes, and every entry above the double rule stays.
  chair: { old: "Chair 2026-27: Maya", next: "Chair 2027-28: Sam" },
  rows: [
    { who: "Maya", what: "Email, Dunmore Engineering", when: "Oct 28" },
    { who: "Maya", what: "Follow-up, Dunmore Engineering", when: "Nov 4" },
    { who: "Dev", what: "LinkedIn, Calloway Foods", when: "Nov 11" },
    { who: "Sam", what: "Call, Harlan Credit Union", when: "Feb 2" },
    { who: "Priya", what: "Email, Summit Freight, declined", when: "Apr 28" },
  ],
  claimTags: [
    { name: "Dunmore Engineering", note: "Yours until Nov 11", mine: true },
    { name: "Calloway Foods", note: "Priya R. until Oct 31", mine: false },
    { name: "Harlan Credit Union", note: "", mine: false },
  ],
  labels: ["Dunmore Engineering", "Calloway Foods", "Harlan Credit Union", "Lakeshore Printing", "Westgate Dental"],
  freeChip: "Claim",
};

// The app, shown with real screenshots of the demo workspace (Northfield Motorsport, a made-up
// club that builds an electric race car). The images live in public/landing/ and were taken from a
// fresh copy of the demo at /try, so every company and person in them is made up.
export const SCREENS = {
  eyebrow: "The app",
  headline: "What your officers actually open",
  sub: "Screenshots from the demo workspace: Northfield Motorsport, a made-up club that builds an electric race car. Open your own copy of it, no sign-up.",
  board: {
    title: "The board",
    body: "Every company in six stages, with who holds it and when it is due on the card.",
    alt: "The Coppice board for Northfield Motorsport: companies in columns from Not contacted to Committed, each card showing a due date and who holds it.",
    src: "/landing/board.webp",
    width: 2200,
    height: 1066,
  },
  drafts: {
    title: "Two drafts, then a fact check",
    body: "An owner verifies the facts in your sponsorship packet. The AI drafts from those facts only, and the check marks anything they don't back up before you send it from your own inbox.",
    optional: "AI is optional. An owner switches it on and sets a monthly limit.",
    shots: [
      {
        src: "/landing/draft-1.webp",
        width: 980,
        height: 1788,
        alt: "Draft 1, a gentle follow-up to Voltline Motors. Its fact check reads: nothing unsupported found.",
      },
      {
        src: "/landing/draft-2.webp",
        width: 980,
        height: 1772,
        alt: "Draft 2, an easier ask. Its fact check flags one line, that the team placed second at the regional race, because no verified fact mentions it.",
      },
    ],
  },
  ask: {
    title: "Ask Coppice",
    body: "Ask in plain words. Every row, date and count comes from your workspace, with Claim one click away.",
    alt: "Ask Coppice answering \"Who's overdue?\": 10 companies are overdue and 3 are free to claim, listed with how late each is, who holds it, and Claim or Log outreach buttons.",
    src: "/landing/ask.webp",
    width: 1600,
    height: 1218,
  },
  capsule: {
    title: "The Time Capsule",
    body: "At the end of the year, a recap counted from your own log, and a handoff the next board can read.",
    shots: [
      { src: "/landing/recap-busiest-month.webp", width: 720, height: 967, alt: "Recap card: the busiest month was October, with 73 outreach entries." },
      { src: "/landing/recap-replies.webp", width: 720, height: 967, alt: "Recap card: 67% of the companies contacted this year replied, 36 of 54." },
      { src: "/landing/recap-said-yes.webp", width: 720, height: 967, alt: "Recap card: 10 companies moved to Committed this year." },
    ],
  },
  scrollHint: "Swipe to see more",
};

// Your agents: connecting Claude, ChatGPT, Cursor or another assistant over MCP, then the design
// philosophy from the launch talk. The tool count is the one /agent shows, and Code Mode's numbers match the Settings page, measured in lib/agent/code-mode.ts (about 14,000 tokens for every tool, about 350 for Code Mode's two).
export const AGENTS = {
  eyebrow: "Connect your agents",
  headline: "Your agent gets the same doors you do.",
  body: "Coppice has an MCP server, so Claude, ChatGPT, Cursor or another assistant can do what an officer does: claim a company, log the email you just sent, set the follow-up, read the queue.",
  link: { href: "/agent", label: "See agent mode", hint: "The page your agent reads: every tool in plain text." },
  more: {
    summary: "How it stays light on your agent",
    items: [
      { title: "Agent mode", body: "The whole site as a list of tools, at /agent, /agent.json and /llms.txt. An agent reads one page and knows how to connect and what each tool takes." },
      { title: "Code Mode", body: "Two of the 54, search_tools and call_tool, reach all the others with the same checks. Loading every tool definition costs an agent about 14,000 tokens before it does anything. The two Code Mode tools cost about 350, roughly 97% less." },
      { title: "Skills", body: "Four downloadable skills teach an agent the club's habits: claim first, log after sending, ask before marking a sponsor committed or declined." },
      { title: "Short answers", body: "Lists come back 50 at a time with a cursor for the rest, so one answer never floods the agent's context." },
    ],
  },
  mock: {
    label: "Example from the Northfield Motorsport demo",
    assistant: "Claude",
    ask: "I just emailed Voltline Motors about a panel on the race car. Log it and remind me in a week.",
    calls: [
      { tool: "claim_company", detail: "Voltline Motors" },
      { tool: "log_outreach", detail: "Email, follow up in 7 days" },
    ],
    reply: "Done. You hold Voltline Motors for 14 days, and it comes back to your queue in a week.",
    row: { name: "Voltline Motors", stage: "Contacted", via: "via assistant" },
  },
};

export const PHILOSOPHY = {
  eyebrow: "Our design philosophy",
  headline: ["Built for agents.", "Answerable to people."],
  tenets: [
    {
      line: "Every door a person has, an agent has too.",
      body: "Whatever an officer can do in the app, their assistant can do over MCP, under the same claim rules. Its changes are stamped via assistant and listed in Settings. Members, roles and the AI budget stay with people.",
    },
    {
      line: "The model writes the words. Code writes the facts.",
      body: "In Ask Coppice, the Monday brief and the stats explainer, every count, date and company is read from your workspace. The AI only writes the sentence around them.",
    },
    {
      line: "AI proposes. A person commits.",
      body: "Drafts open in your own mail, and suggestions wait as cards for your yes. Coppice never sends an email. AI and assistants stay off until an owner switches them on, and each member picks read only or read and change.",
    },
  ],
};

export const FEATURES = {
  headline: "Everything in the app",
  sub: "Claims, the queue and the board, plus Smart import, research briefs, Prospect Scout, the Monday brief and the rest, each with the detail of how it works.",
  seeAll: "See all features",
  seeFewer: "Show fewer",
  // Each feature's long paragraph opens on request.
  moreDetail: "More about this",
  lessDetail: "Less",
  items: [
    {
      icon: "claim",
      title: "Claim before you contact",
      short: "One officer holds a company at a time, so nobody gets pitched twice.",
      detail: "While a claim is live, nobody else can log outreach, change the stage or archive that company. Two clicks in the same second still produce one holder, and owners can release a claim from an officer who went quiet.",
    },
    {
      icon: "queue",
      title: "A follow-up queue as the home screen",
      short: "Every company whose follow-up date has arrived.",
      detail: "Each row shows how many days overdue it is and your last note. Mine narrows the list to companies you hold, and companies nobody has contacted yet sit in their own list.",
    },
    {
      icon: "board",
      title: "A stage board",
      short: "Six stages from first contact to a decision.",
      detail: "Not contacted, Contacted, Replied, In conversation, Committed and Declined. Logging the first outreach moves a company to Contacted, and every later move records who made it.",
    },
    {
      icon: "log",
      title: "An outreach log on every company",
      short: "Emails, LinkedIn messages and conversations, all on the company.",
      detail: "Each entry shows the date, who logged it, the channel and what was said, plus the next follow-up date. The record is still there when the person who knew the contact has graduated.",
    },
    {
      icon: "stats",
      title: "Template stats, and one-change experiments",
      short: "Which pitch gets replies, read out in plain words, and a way to test a small change.",
      tag: "AI, optional",
      detail: "The stats page shows each template's reply rate with its likely range, and says too few yet until a sample is big enough. Explain these numbers puts words around figures the page already shows. An owner can try a one-change variant of a template: Coppice checks that it changes one thing, then it runs against the original while the log form suggests whichever has the fewest sends.",
    },
    {
      icon: "import",
      // A non-breaking hyphen keeps "look-alikes" whole when the title wraps.
      title: "Import, with look\u2011alikes shown together",
      short: "Bring in last year's CSV and decide group by group.",
      detail: "Upload up to 2,000 rows and point each column at a field. Names are compared without capitals, punctuation or endings like Inc and LLC, and websites without www, so near-duplicates appear side by side.",
    },
    {
      icon: "smart",
      title: "Smart import for messy notes",
      short: "Read the free-text cells of a sheet, and keep what you agree with.",
      tag: "AI, optional",
      detail: "A note like emailed 3/2 by Sam, said reach out in Aug becomes a proposed stage, dates and a contact, each with the text it came from. You use, change or leave out every proposal before anything is imported.",
    },
    {
      icon: "facts",
      title: "A fact sheet read from your packet",
      short: "Every fact keeps its quote and page number.",
      tag: "AI, optional",
      detail: "Upload the sponsorship packet and the facts in it are listed for an owner to verify, edit or delete. A fact that was not verified cannot appear in a draft.",
    },
    {
      icon: "draft",
      title: "Drafts with a fact check",
      short: "Two drafts from verified facts, checked before you send.",
      tag: "AI, optional",
      detail: "The draft opens in your own Gmail or Outlook, or you can copy it. Under each draft a fact check marks, as you type, numbers, links and “we worked together before” lines your verified facts don't back up. Press Check with AI and it also reads the draft against the research brief items your team accepted for the company and the company's own logged history, such as a move to Committed last year.",
    },
    {
      icon: "brief",
      title: "Research briefs from approved pages",
      short: "A brief on who to contact, quoted from pages an owner approved.",
      tag: "AI, optional",
      detail: "An owner lists the pages Coppice may read, such as a company's careers or giving page, in Settings. A brief on a company's page lists its official ways in, and every line quotes the page it came from.",
    },
    {
      icon: "scout",
      title: "Prospect Scout",
      short: "New companies to approach, each quoted from a page an owner approved.",
      tag: "AI, optional",
      detail: "An owner marks pages for Scout in Settings, such as another club's sponsor page. Find prospects lists the companies those pages name, each with the line that names it, and leaves out the ones you already have. Nothing becomes a company until a member adds it.",
    },
    {
      icon: "monday",
      title: "The Monday brief",
      short: "Last week and the week ahead, at the top of the queue.",
      tag: "AI, optional",
      detail: "Once a week the queue opens with a short card: what went out, what came back, what is overdue, what is due by Sunday and which claims are about to end. Coppice counts every number itself, and the AI only writes the sentence around them.",
    },
    {
      icon: "assistants",
      title: "For people building with AI agents",
      short: "Optional and off by default. An owner can let members connect ChatGPT, Cursor or another assistant. Everything an assistant changes is marked, and permanent deletes still need your yes.",
      detail: "Each member decides whether their assistant may only read, or also make changes as them. An assistant cannot change members, roles, the claim window, the AI settings or the assistants switch. Claims, outreach, stage moves and follow-up dates it makes are marked via assistant. Every change is listed in Settings for the whole team, and lines about who is leaving show to owners only. The /agent page lists every tool, with four downloadable skills and a two-tool Code Mode for agents with small context.",
      href: "/agent",
      linkLabel: "Coppice for AI agents",
    },
    {
      icon: "ask",
      title: "Ask Coppice",
      short: "Ask about your pipeline in plain words and get the matching companies, read from your workspace.",
      detail: "One short AI request (one AI credit) turns your question into a filter. Coppice then reads the answer from your own workspace, so every row, date and number on screen comes from your data. Anything it suggests changing waits as a card for you to confirm.",
    },
    {
      icon: "capsule",
      title: "A Time Capsule for the next board",
      short: "Your year as a keepsake, and a handoff the incoming board can read.",
      tag: "AI, optional",
      detail: "Every member can page through a recap of the year, with every number counted from your own outreach log. At turnover an owner builds a handoff of relationship cards, a playbook and a re-contact calendar, approves each card, and publishes it. Optional AI reads the notes into the cards, and a line is kept only if its quote is in the note. Anyone can then ask the archive a question and get an answer with the quotes behind it.",
    },
  ],
};

// The name, told in two lines beside the final call's stool.
export const NAME = {
  pronunciation: "KOP-iss",
  paragraph: "Coppicing is an old woodland practice: cut a tree to its stump and new stems grow from the same roots. A club board graduates every year, and the next one grows from what the last one kept.",
};

export const TRUST = {
  headline: "Four things we decided Coppice would never do",
  items: [
    { title: "We left out the send button on purpose.", body: "A draft opens in your own Gmail or Outlook compose window, and you press Send from your own address. Coppice never connects to your inbox." },
    { title: "Nothing is merged for you.", body: "Look-alike companies are flagged and shown together. Nothing is merged, blocked or deleted until a person decides what to do with the group." },
    { title: "Coppice's AI never edits your data.", body: "Coppice's own AI drafts text and lists facts from a packet. A fact cannot be used in a draft until the owner verifies it, and a draft stays on the screen until you send it from your own inbox.\n\nA stage, a claim, a follow-up date or a log entry changes only when a member does it, in the app or through an assistant they connected and allowed to make changes." },
    { title: "One team cannot see another.", body: "Every workspace is separated inside the database, using row-level security in Postgres, so one team's companies, notes and members are not visible to another team's accounts." },
  ],
  comingTitle: "Coming next",
  comingNote: "Announced, not built yet. Nothing here exists in the app today.",
  // Nothing is announced right now. The landing page hides this section while the list is empty.
  coming: [] as { tag: string; title: string; body: string }[],
  privacyTitle: "Privacy notes",
  // The short notes shown on the landing page. Each one is a summary of the full notes in `privacy`
  // below, which the Privacy page prints in full under "Every detail, by feature".
  privacyShort: [
    { title: "AI is optional", body: "An owner turns it on for the whole workspace and sets how many AI credits it may use in 30 days. With AI off, nothing is sent to an AI provider." },
    { title: "Names are held back", body: "Drafts are written with placeholders for names, and email addresses and phone numbers are masked. A name typed into a note, a packet or a template can still reach the provider, so leave those out." },
    { title: "Two AI providers", body: "Most AI features use Google's Gemini, which may use what it receives to improve its products. Text most likely to hold names goes to Groq, which says it doesn't keep it by default, apart from logs it may hold for up to 30 days. When Google's free daily quota runs out, the shorter Gemini features go to Groq instead, with the same text." },
    { title: "Assistants you connect are separate", body: "Whatever a connected assistant reads goes to the company behind it. Assistants have their own switch in Settings, off by default." },
    { title: "Emails stay with owners", body: "Officers do not see other members' email addresses. Only owners can view them." },
    { title: "Contacts never log in", body: "Company contacts never log in and never receive anything from Coppice." },
    { title: "Archiving keeps the history", body: "An archived company leaves the board and queue, and it can be unarchived later." },
    { title: "Previous versions last one hour", body: "When a company or contact is edited, Coppice keeps the value it replaced for one hour so it can be put back, then deletes it." },
  ],
  privacyMore: "Read every detail on the Privacy page",
  // The full notes, one per subject. Printed on the Privacy page (app/privacy/page.tsx). Every
  // sentence here is a fact someone relied on, so add to these and never drop one.
  privacy: [
    { title: "AI is optional", body: "The owner turns it on or off for the whole workspace and sets how many AI credits the workspace may use in a 30-day period. With AI off, none of the text below is sent anywhere." },
    { title: "What is kept from the AI", body: "Google's free Gemini tier may use what it receives to improve Google's products. So a draft is written with placeholders for first name, sender name and organization name, and Coppice fills in the real names after it comes back. Email addresses and phone numbers in US or international (+) format are masked in drafts, packets and claim checks. Other names can't be caught that way: a name in your packet, in a note, or typed into a draft you check again does reach the provider, so leave those out. The same goes for a template you base a draft on, so keep names out of templates. Smart import, if you turn it on for a CSV import, sends Gemini the sheet's headers only when they are plain spreadsheet words (like “Last contacted”), and otherwise their shape (like “2 words”), the company names and industries from columns plainly labeled as such (like “Company” or “Industry”), and, for up to 15 sample rows, only the shape of its other cells (like “6 words, has a date”). To spot look-alikes it also sends Gemini the sheet's company names and the names of the companies already saved in this workspace, archived ones included, each cut before any note (“Acme (ask Dana)” is sent as “Acme”) or left out if it is only a note; with more than 600 names in all, that check is skipped. It sends its free-text cells, which can include names, to Groq instead, with email addresses and phone numbers in US or international (+) format masked; Groq says it doesn't keep what it's sent by default, apart from logs it may hold for up to 30 days to look into errors or abuse. A research brief sends Gemini only the public text and addresses of pages an owner approved, with email addresses and phone numbers masked (numbers of 7 or more digits written in groups with spaces, dashes, dots, slashes or brackets, as in most countries, and numbers of 10 or more digits written in one run, in any script's digits, fullwidth ones included; a date, or a run of dates and years, standing on its own is left alone), plus the company's name and website and your verified facts that name a sponsorship tier or price, so the brief can suggest which tier to ask for, never your notes or contacts. Prospect Scout sends Gemini only the public text of pages an owner marked for Scout, image descriptions included, with email addresses and phone numbers masked the same way, never your companies, notes or contacts. An AI assistant you connect to Coppice yourself is different: whatever it reads, including contact names and emails, notes, the values a change replaced in the last hour and outreach, members' names, facts, templates, stats and handoff cards, goes to the company behind that assistant, whether or not Coppice's own AI is on. Assistants have their own switch in Settings, off by default." },
    { title: "The Time Capsule and Ask the Archive", body: CAPSULE_PRIVACY },
    { title: "The Monday brief", body: WEEKLY_BRIEF_PRIVACY },
    { title: "What does go to the provider", body: "While AI is on: the text of the packet you uploaded, your verified facts, the company's name, industry, website and stage, the contact's job title, any note you add to a draft request, on a follow-up the date and channel of each of the last five earlier outreach entries, whether they replied and whether that reply was followed by a decline, and the subject of its AI draft with the names put back to placeholders, the text of each draft for the claim check, with the research brief items someone accepted for that company (the brief's own text, written from public pages an owner approved, never the notes field itself) and a summary of the company's history by board year (how many outreach entries and replies, and the month of any move to Committed or Declined, never note text, names or who did what), and for a research brief, the public text and addresses of the pages an owner approved, plus your verified facts that name a sponsorship tier or price, so the brief can suggest which tier to ask for, and for Prospect Scout, the public text of the pages an owner marked for Scout, image descriptions included, with each page's address. Keep anything private out of the packet and your notes. A template you base a draft on is sent as well, masked the same way. Explain these numbers on the stats page sends the template names and the numbers on that page, never a note, a company or a contact. The Template Lab sends the text of the one template an owner tries a variant of, masked the same way, and up to 40 verified facts. Check with AI on a template sends the text of that one template and the verified facts; a template with contact details is not sent. Ask Coppice sends Groq your question, your last few questions in that conversation, the names of companies it just showed you, and the industry names your workspace uses, and Groq keeps them as described above. Notes, contacts and outreach history are not sent; answers are read from your workspace by code. When Google's free daily quota runs out, a draft, a claim check, Smart import's column and look-alike steps, the writing step of a research brief, Explain these numbers and the Template Lab are sent to Groq instead, with the same text they would have sent Google. Reading a packet, research pages and Scout pages never moves to Groq." },
    { title: "Emails stay with owners", body: "Officers do not see other members' email addresses. Only owners can view them." },
    { title: "Contacts never log in", body: "Company contacts never log in and never receive anything from Coppice." },
    { title: "Archiving keeps the history", body: "An archived company leaves the board and queue, and it can be unarchived later." },
    { title: "Previous versions last one hour", body: "When someone changes a company's name, industry, website or notes, or a contact's name, email or title, Coppice keeps the value it replaced for one hour so it can be put back. After that it is never shown again, and it is deleted from Coppice's database, usually within minutes and otherwise by a daily cleanup. Backups of the database can keep it for their retention period. Only the latest previous value of each field is kept. Coppice's own AI never reads it. An assistant you connect can read it, like the rest of the company page, so it goes to the company behind that assistant." },
  ],
};

export const START = {
  headline: "Setting up",
  note: "You need a Google account and last year's sheet, if you have one.",
  steps: [
    { title: "Sign in with Google", body: "One click, with no new password to remember." },
    { title: "Create your workspace, or join your chair's", body: "The chair who creates it becomes its Owner. Invited officers sign in and press Join." },
    { title: "Invite officers and set the claim window", body: "1 to 60 days, 14 by default. Coppice never sends email, so Settings gives you an invite message to send yourself." },
    { title: "Import your sheet and start claiming", body: "Upload last year's CSV, sort out any look-alikes, then claim the first company you plan to contact." },
  ],
};

export const FAQ = [
  { q: "Is Coppice free?", a: "Yes. There is no paid plan, for student teams or anyone else, and no limit on how many officers you add." },
  {
    q: "How do we get a workspace?",
    a: "Sign in with Google and create one. You become its Owner and invite your officers by email address. One person can own up to two workspaces.",
  },
  {
    q: "Who can see our data?",
    a: "Only the members of your workspace. Every workspace is separated inside the database, so another team's accounts cannot read your companies, notes or members. Officers do not see other members' email addresses, and your contacts never get a login.",
  },
  { q: "Does Coppice send email?", a: "No. Drafts open in your own Gmail or Outlook, and you send them from your own address. Coppice only records that you reached out, when you tell it." },
  {
    q: "What happens when a claim expires?",
    a: "At the end of your team's claim window, the company shows who held it and that the claim expired, and any officer can claim it. Logging outreach before then renews the claim for another full window. An owner can also force-release a claim earlier, and a claim is released if its holder leaves the workspace.",
  },
  {
    q: "What about Microsoft or Outlook accounts?",
    a: "Sign-in is with Google today. Your outreach can still come from any inbox: drafts open in Gmail, in Outlook on the web with a work or school Microsoft 365 account, or in your computer's default mail app.",
  },
  {
    q: "What happens at board turnover?",
    a: "The workspace and everything in it stays. The outgoing chair makes the incoming chair an Owner in Settings, then steps down to Officer or leaves, and the new board can open any company to read its outreach entries, notes and stage changes. Claims held by someone who leaves the workspace are released. The Time Capsule gathers the year into a handoff the owners approve and publish, so the new board starts from what the old one learned.",
  },
  {
    q: "What are the AI limits?",
    a: "AI is off until an owner turns it on. It works as soon as it is on. Each person can own one workspace with AI on. A workspace then gets 300 AI credits in every 30 days unless the owner changes that number, and each person has a daily limit on drafts, research briefs and questions. Everything else in Coppice works with AI off.",
  },
  {
    q: "Can we leave, and what happens to our data?",
    a: "An owner can delete the workspace and everything in it from Settings at any time, and anyone can ask for their account to be deleted through the Privacy page. There is no export button yet.",
  },
];

export const FINAL = {
  headline: "Leave the next board something to read.",
  subhead: "Setting up takes a Google sign-in and a CSV.",
};

export const FOOTER = {
  tagline: "New board, same roots.",
  // The nav above already lists the page's sections, so the footer carries what it lacks.
  links: [
    { href: "#features", label: "Features" },
    { href: "#faq", label: "FAQ" },
  ],
  contact: "Contact",
  agentMode: "For AI agents",
  builder: "We built Coppice after running sponsorship outreach out of a shared sheet.",
  copyright: "© 2026 Coppice",
};

// The strip under the hero: schools whose student teams use Coppice. Edit this list to add or
// remove one, and the carousel picks it up.
export const PROOF = {
  agentsTitle: "Works with the AI assistants you already use",
  agents: [
    { id: "claude", name: "Claude" },
    { id: "chatgpt", name: "ChatGPT" },
    { id: "cursor", name: "Cursor" },
    { id: "copilot", name: "Copilot" },
    { id: "gemini", name: "Gemini" },
  ],
  schoolsTitle: "Trusted by teams at",
  schools: ["Purdue University", "University of Michigan", "University of Waterloo", "Vanderbilt University", "Carnegie Mellon University", "New York University", "University of Toronto"],
} as const;

/* The launch video behind the hero's poster. To ship a new cut, replace the file at
   public/video/coppice-launch.mp4 and keep this path. The poster is a still of the demo workspace's
   queue (public/landing/video-poster.webp), so the first thing a visitor sees is made-up data. */
export const DEMO = {
  label: "Watch Coppice in action",
  length: "77 seconds",
  title: "Coppice in 77 seconds",
  close: "Close",
  src: "/video/coppice-launch.mp4",
  poster: "/landing/video-poster.webp",
} as const;
