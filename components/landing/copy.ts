import askImage from "@/public/landing/ask.webp";
import filmPoster from "@/public/landing/poster-film.webp";
import recapMonth from "@/public/landing/recap-busiest-month.webp";
import recapReplies from "@/public/landing/recap-replies.webp";
import recapSaidYes from "@/public/landing/recap-said-yes.webp";
import { CAPSULE_PRIVACY } from "@/lib/capsule/limits";
import { DEMO_LIMITS } from "@/lib/demo/limits";
import { WEEKLY_BRIEF_PRIVACY } from "@/lib/weekly-brief/privacy";

// The pictures are imported, so each one's address carries a hash of its contents: a browser keeps
// it for a year, and a new picture under the same file name gets a new address.
type Imported = { src: string; width: number; height: number };
const picture = ({ src, width, height }: Imported) => ({ src, width, height });

// Landing copy for Coppice. Items that are announced and not yet built are labeled "Coming next"
// or "Later" wherever they appear. Every example tells one story: Northfield Motorsport, the made-up
// club of the demo workspace (lib/demo/sponsors.ts), with its companies and its officers Taylor,
// Riley and Jordan.

export const NAV_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#app", label: "The app" },
  { href: "#features", label: "Features" },
  { href: "#agents", label: "Your agents" },
  { href: "#faq", label: "FAQ" },
];

export const HERO = {
  eyebrow: "New board, same roots.",
  headline: "Sponsorship outreach your club keeps when the board graduates.",
  subhead:
    "The free sponsor tracker for student clubs. Nobody emails the same company twice, follow-ups come back on time, and next year's board starts with everything you learned.",
  micro: "Free, no credit card.",
  tryDemo: "Try the demo workspace",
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

// Straight after the hero: what goes wrong in a shared sheet, and what Coppice does about each.
export const SHEET = {
  headline: "A shared sheet loses sponsors. Coppice keeps them.",
  before: "In the sheet",
  after: "Coppice fixes all three",
  // One row per problem: the cells of the old sheet and what went wrong in them, then the same company
  // in Coppice and what it does about it.
  gaps: [
    { id: "twice", company: "Voltline Motors", cells: ["Taylor, Oct 9", "Jordan, Oct 11"], wrong: "Emailed twice by two people", fix: "One person per company", how: "Claim it, and everyone sees it's yours." },
    { id: "slipped", company: "Brightcell Batteries", cells: ["Follow up Oct 12", ""], wrong: "Nobody remembered", fix: "Follow-ups come back to you", how: "Pick a date once. It's in your queue that day." },
    { id: "gone", company: "Halvorsen Robotics", cells: ["Ask Dana", "Dana graduated"], wrong: "Nobody knows what was said", fix: "The next board knows everything", how: "Every email, call and note stays with the company." },
  ],
};

export const SEASONS = {
  headline: "A year in Coppice, from import to handover",
  steps: [
    {
      season: "Autumn",
      tab: "Import",
      title: "Import last year's sheet",
      body: "Upload it or paste it in. Coppice spots the duplicates and you decide what stays.",
      beats: ["Read 42 rows", "Match the columns", "Sort out duplicates"],
    },
    {
      season: "Winter",
      tab: "Claim",
      title: "Claim a company before you contact it",
      body: "It's yours for two weeks. Everyone else sees your name on it, so nobody pitches it twice.",
      beats: ["Find a free company", "Claim it", "Jordan sees it's taken"],
    },
    {
      season: "Spring",
      tab: "Log and follow up",
      title: "Send from your inbox, then log it",
      body: "Write one line about what you said and pick when to follow up. Coppice brings it back that day.",
      beats: ["Write one line", "Pick a follow-up date", "It comes back that day"],
    },
    {
      season: "Summer",
      tab: "Turnover",
      title: "The next board inherits the story",
      body: "Officers graduate and the workspace stays. The next chair opens any company and picks up where you left off.",
      beats: ["Close the year", "Hand over to the next chair", "Everything stays"],
    },
  ],
  // The right page of the book, one pane per step. Autumn: the old sheet, its columns and a look-alike pair.
  sheet: {
    title: "Last year's sheet",
    headers: ["Company", "Contact", "Follow-up"],
    // What each header fills in the app, read out for screen readers beside the tick.
    mapped: ["Company name", "Contact name", "Notes"],
    rows: [
      ["Voltline Motors", "Dana", "Oct 9"],
      ["Brightcell Batteries", "Marcus", "Oct 12"],
      ["Coilwerk Engineering", "Elena", "Nov 2"],
    ],
    more: "39 more rows",
  },
  lookalike: {
    title: "Same company?",
    rows: [
      { row: "Row 12", name: "Halvorsen Robotics", pick: "Import" },
      { row: "Row 31", name: "halvorsen robotics inc", pick: "Skip" },
    ],
    choices: ["Import", "Skip"],
  },
  imported: { title: "Imported from the sheet", body: "Imported 41 of 42 rows. 1 look-alike skipped, nothing merged." },
  // Winter: the claim ticket for Voltline Motors, then the second officer's attempt.
  claim: {
    title: "Claim ticket",
    company: "Voltline Motors",
    free: "Not claimed.",
    mine: "You hold this until Dec 15.",
    button: "Claim",
    chip: "Yours until Dec 15",
    attempt: "Jordan pressed Claim at 9:02",
    refusal: "Jordan sees: Held by Taylor until Dec 15",
  },
  // Spring: a fast log entry, the ledger row it becomes, and the company coming back on its date.
  log: {
    title: "New entry",
    channels: ["Email", "LinkedIn", "In person", "Other"],
    channelPicked: 0,
    note: "Sent the intro deck. Asked for a call.",
    followLabel: "Follow up on",
    follows: ["Dec 8, 7 days out"],
    followPicked: 0,
    save: "Log outreach",
    saved: "Logged.",
  },
  due: {
    title: "Back in the queue",
    company: "Voltline Motors",
    before: "Due Dec 8",
    after: "Due today",
    stageBefore: "Contacted",
    stageAfter: "Moved to Replied",
  },
  kept: "Kept on file",
  // Summer: the chair changes, and every entry above the double rule stays.
  chair: { old: "Chair 2026-27: Taylor", next: "Chair 2027-28: Riley" },
  rows: [
    { who: "Taylor", what: "Email, Voltline Motors", when: "Dec 1" },
    { who: "Taylor", what: "Follow-up, Voltline Motors", when: "Dec 8" },
    { who: "Jordan", what: "LinkedIn, Ironpine Tire Supply", when: "Dec 10" },
    { who: "Riley", what: "Call, Halvorsen Robotics", when: "Feb 2" },
    { who: "Jordan", what: "Email, Ambermoor Law Group, declined", when: "Apr 28" },
  ],
  claimTags: [
    { name: "Voltline Motors", note: "Yours until Dec 15", mine: true },
    { name: "Halvorsen Robotics", note: "Riley C. until Dec 9", mine: false },
    { name: "Coilwerk Engineering", note: "", mine: false },
  ],
  labels: ["Coilwerk Engineering", "Voltline Motors", "Brightcell Batteries", "Halvorsen Robotics", "Orbitek Sensors"],
  freeChip: "Claim",
};

// What the asterisk beside an AI feature's title says when it is pressed (components/landing/ai-note.tsx).
export const AI_NOTE = "AI is a configurable option in the workspace.";

// Real screenshots of the demo workspace, in public/landing/. The app's own empty pages show them
// (components/ledger/empty-state.tsx); the landing page draws its scenes in HTML instead.
export const APP_SHOTS = {
  ask: {
    alt: "Ask Coppice answering \"Who's overdue?\": 10 companies are overdue and 3 are free to claim. The first three are listed with how late each is, who holds it, and a Claim button.",
    ...picture(askImage),
  },
  capsule: [
    { ...picture(recapMonth), alt: "Recap card: the busiest month was October, with 73 outreach entries." },
    { ...picture(recapReplies), alt: "Recap card: 67% of the companies contacted this year replied, 36 of 54." },
    { ...picture(recapSaidYes), alt: "Recap card: 10 companies moved to Committed this year." },
  ],
};

// The app, one moving scene per feature. Each scene zooms in on one thing and plays it, so a visitor
// knows where to look.
export const SCREENS = {
  eyebrow: "The app",
  headline: "Every sponsor, and who's talking to them",
  board: {
    title: "See it all on one board",
    columns: ["Contacted", "Replied", "In conversation"],
    moves: [
      { title: "Move a sponsor along", body: "They replied? Drag the card over and the whole team sees it." },
      { title: "See who has it", body: "If a teammate is already talking to them, their name is on the card." },
    ],
    hero: { name: "Voltline Motors", note: "Asked for a call", chip: "You" },
    held: { name: "Halvorsen Robotics", note: "Likes the robot arm idea", chip: "Riley", refusal: "Riley has this one until Dec 9" },
    others: [
      ["Juniper Hill Credit Union", "Arborline Freight"],
      ["Thornbury Steel Supply"],
      ["Ironpine Tire Supply", "Brightcell Batteries", "Wrenfield Engineering"],
    ],
  },
  drafts: {
    title: "Emails that write themselves and check themselves",
    body: "Coppice writes the email from your club's real facts, then catches any line it can't back up. You press send from your own inbox.",
    to: "Dana, Voltline Motors",
    subject: "A spot for Voltline on this year's car",
    lines: ["Hi Dana,", "We're 34 students building an electric race car, and we'd love Voltline on it this season."],
    flagged: "Our team placed second at the regional race last spring.",
    last: "Could we find 15 minutes next week?",
    flag: { title: "Not in your facts", body: "Nothing on your fact sheet mentions a second place. Cut it, or add it if it's true." },
    fixed: "Nothing flagged",
    send: "Open in Gmail",
  },
  ask: {
    title: "Ask Coppice",
    body: "A chatbot that already knows your whole sponsor list. Ask it who to chase and it tells you.",
    questions: [
      {
        ask: "Who's overdue?",
        answer: "10 companies are overdue. 3 are free to claim.",
        rows: [
          { name: "Ironpine Tire Supply", note: "4 days overdue", held: "Jordan" },
          { name: "Sprocketworks Bicycle Co", note: "4 days overdue" },
          { name: "Saltmarsh Tool Supply", note: "3 days overdue" },
        ],
      },
      {
        ask: "Who can I email today?",
        answer: "16 companies nobody has contacted yet.",
        rows: [
          { name: "Duneview Motorsports Park", note: "Racing" },
          { name: "Arborline Freight", note: "Trucking" },
          { name: "Coilwerk Engineering", note: "Motors" },
        ],
      },
      {
        ask: "Who said yes this year?",
        answer: "10 sponsors are committed.",
        rows: [
          { name: "Carbonridge Composites", note: "Committed in November" },
          { name: "Lumenray Lighting", note: "Committed in October" },
          { name: "Axisflow Simulation", note: "Committed in October" },
        ],
      },
    ],
    claim: "Claim",
    claimed: "Claimed",
  },
  capsule: {
    eyebrow: "The Time Capsule",
    title: "Your year, played back",
    body: "Every email, reply and yes, turned into a story your board can watch. Then it all goes to the next one.",
    // `to` counts up when its card comes round.
    cards: [
      { id: "month", kicker: "The busiest month", big: "October", line: "73 emails and calls went out." },
      { id: "replies", kicker: "The replies", to: 67, suffix: "%", line: "of the companies you wrote to wrote back." },
      { id: "yes", kicker: "The ones that said yes", to: 10, line: "sponsors on board this year.", names: ["Carbonridge Composites", "Lumenray Lighting", "and 8 more"] },
      { id: "next", kicker: "For the next board", big: "Over to you", line: "Every conversation, handed on with its story." },
    ],
  },
};

// Your agents: connecting Claude, ChatGPT, Cursor or another agent over MCP, then the design
// philosophy from the launch talk.
export const AGENTS = {
  eyebrow: "Connect your agents",
  headline: "Let Claude, ChatGPT or Cursor do the logging",
  body: "Tell the AI agent you already use what you just did. It claims the company, logs the email and sets the follow-up in Coppice for you.",
  link: { href: "/agent", label: "See agent mode" },
  mock: {
    agent: "Claude",
    ask: "I just emailed Voltline Motors about a panel on the race car. Log it and remind me in a week.",
    calls: [
      "Claimed Voltline Motors",
      "Logged your email, follow-up in 7 days",
    ],
    reply: "Done. Voltline Motors is yours, and it comes back to your queue in a week.",
    row: { name: "Voltline Motors", stage: "Contacted", via: "via agent" },
  },
};

export const PHILOSOPHY = {
  eyebrow: "Our design philosophy",
  headline: ["AI proposes.", "A person commits."],
  body: "AI can draft, suggest and look things up. Your team decides what happens, and every change an agent makes for you is listed in Settings.",
  card: { from: "Coppice suggests", what: "Follow up with Voltline Motors on Tuesday", yes: "Confirm", no: "Dismiss", done: "Confirmed by Taylor" },
};

export const FEATURES = {
  headline: "From the first cold email to the signed sponsor",
  sub: "Bring your list, find out which pitch works, and start every Monday knowing who to write to.",
  // Each card's small example is drawn in features.tsx, by `id`. `ai` puts the asterisk on the title.
  items: [
    { id: "import", title: "Bring your spreadsheet", body: "Upload it or paste it. Duplicates are caught on the way in." },
    { id: "queue", title: "Know who to chase today", body: "Open Coppice and the follow-ups due today are on top." },
    { id: "stats", title: "Find the pitch that works", body: "See which email gets replies, then send more of it." },
    { id: "smart", title: "Turn messy notes into a plan", body: "\u201CEmailed 3/2, try again in Aug\u201D becomes a stage and a date.", ai: true },
    { id: "facts", title: "Write your facts once", body: "Upload your sponsor packet and every email gets the numbers right.", ai: true },
    { id: "monday", title: "Start Monday with a plan", body: "What went out, who answered, and what's due this week.", ai: true },
    { id: "brief", title: "Know who to contact", body: "A short brief on each company, from pages you approve.", ai: true },
    { id: "scout", title: "Find new sponsors", body: "Companies that already sponsor clubs like yours.", ai: true },
  ],
};

// The name, told in two lines beside the final call's stool.
export const NAME = {
  pronunciation: "KOP-iss",
  paragraph: "To coppice a tree is to cut it back so it regrows from the same roots. Your board does that every year.",
};

export const TRUST = {
  headline: "Four things Coppice will never do",
  items: [
    { title: "Send an email for you.", body: "Drafts open in your own Gmail or Outlook. You press send, from your own address." },
    { title: "Merge your companies.", body: "Possible duplicates are shown side by side, and you decide." },
    { title: "Let its AI edit your data.", body: "Coppice's own AI drafts and suggests. Changes come from your team, or from an agent a member connects." },
    { title: "Show your sponsors to another club.", body: "Every workspace is walled off. Only the people you invite can open it." },
  ],
  privacyTitle: "Privacy notes",
  // The short notes shown on the landing page. Each one is a summary of the full notes in `privacy`
  // below, which the Privacy page prints under "Every detail, by feature".
  privacyShort: [
    { title: "AI is your call", body: "It stays off until an owner turns it on. Then the text a feature needs goes to an outside AI provider, and that company may use it to improve its products." },
    { title: "Contact details are hidden from it", body: "Email addresses and phone numbers are masked first. Names you type into notes can still get through, so leave them out." },
    { title: "Sponsors never hear from Coppice", body: "Your contacts don't get an account, an email or anything else from us." },
    { title: "You can leave any time", body: "Download your companies, contacts and outreach as spreadsheets, or delete it all." },
  ],
  privacyMore: "Read the Privacy page",
  // The full notes, one per subject, printed on the Privacy page (app/privacy/page.tsx). The providers
  // are named once, on that page, and nowhere else on the site.
  privacy: [
    { title: "AI is optional", body: "An owner turns it on or off for the whole workspace and sets how many AI credits it may use in 30 days. With AI off, nothing is sent to an AI provider." },
    { title: "What does go to the provider", body: "Drafts and the fact check send your verified facts, the company's name, industry, website and stage, the contact's job title, the note you add, the template you picked and the draft itself. A follow-up adds the dates and channels of recent outreach, whether they replied, and the subject of its last AI draft. The fact check also sends the research your team accepted for that company and a count of its past outreach by year. The fact sheet sends the text of the packet you upload. Smart import sends column headers, company names, industries, the free-text cells of your sheet and the names of companies you already saved. Ask Coppice sends your question, your last few questions in that conversation, the names of companies it just showed you, and the industry names your workspace uses, never notes, contacts or outreach history. Explain these numbers sends template names and the numbers on that page. The Template Lab and Check with AI send that template's text and your verified facts. Research briefs and Prospect Scout send the public text of pages an owner approved, and a brief adds the company's name and website and the facts that name a sponsorship tier or price." },
    { title: "What is kept from the AI", body: "Email addresses and phone numbers in common formats are masked before anything is sent. Drafts are written with placeholders for the contact's name, your name and your club's name, and Coppice fills them in afterwards. Masking can't catch a name typed into a note, a packet, a template or a sheet, so leave those out." },
    { title: "The Time Capsule and Ask past boards", body: CAPSULE_PRIVACY },
    { title: "The Monday brief", body: WEEKLY_BRIEF_PRIVACY },
    { title: "Agents you connect", body: "Whatever a connected agent reads goes to the company behind it, including contact names and emails, notes, and the values a change replaced in the last hour. Coppice's masking does not apply. Agents have their own switch in Settings, off by default, and it works whether or not Coppice's own AI is on." },
    { title: "Emails stay with owners", body: "Officers do not see other members' email addresses. Only owners can view them." },
    { title: "Contacts never log in", body: "Company contacts never log in and never receive anything from Coppice." },
    { title: "Archiving keeps the history", body: "An archived company leaves the board and queue, and it can be unarchived later." },
    { title: "Previous versions last one hour", body: "When someone changes a company or a contact, Coppice keeps the value it replaced for one hour so it can be put back. Then it is deleted from Coppice's database, usually within minutes and otherwise by a daily cleanup. Backups of the database can keep it for their retention period. Coppice's own AI never reads it. An agent you connect can read it." },
  ],
};

export const START = {
  headline: "Set up before your next meeting",
  steps: [
    { title: "Sign in with Google", body: "Name your club and your workspace is ready." },
    { title: "Bring your list", body: "Upload last year's sheet or paste it in." },
    { title: "Invite your officers", body: "They sign in, claim a company and start emailing." },
  ],
};

export const FAQ = [
  { q: "Is it really free?", a: "Yes. Every feature, for as many officers as you have. There is no paid plan and no card to enter." },
  { q: "Do we have to start our list over?", a: "No. Upload the spreadsheet you already have, or copy and paste it in. Coppice reads the columns and catches duplicates." },
  { q: "Will my officers actually use it?", a: "They only need to do two things: claim a company, and write one line after they email it. Coppice brings up the follow-up for them." },
  { q: "What if two of us want the same company?", a: "Whoever claims it first has it, and everyone else sees their name on it. If they go quiet, the claim runs out and anyone can pick it up." },
  { q: "Do we have to use the AI?", a: "No. It stays off until an owner turns it on, and everything else works without it." },
  { q: "What happens when our board graduates?", a: "Make next year's chair an owner and leave. Every company, note and reply is there for them." },
  { q: "Can we get our data out?", a: "Any time. An owner can download it all as spreadsheets, or delete the workspace." },
  { q: "Can I look around first?", a: "Yes. The demo opens a full workspace you can click through, and nothing you do there is kept." },
];

export const FINAL = {
  headline: "Leave the next board something to read.",
  subhead: "Start with the sheet you already have.",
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
};

// The strip under the hero: schools whose student teams use Coppice. Edit this list to add or
// remove one, and the carousel picks it up.
export const PROOF = {
  agentsTitle: "Works with your AI agents",
  agents: [
    { id: "claude", name: "Claude" },
    { id: "chatgpt", name: "ChatGPT" },
    { id: "cursor", name: "Cursor" },
    { id: "copilot", name: "Copilot" },
    { id: "gemini", name: "Gemini" },
  ],
  schoolsTitle: "Trusted by teams at",
  schools: ["Purdue University", "University of Michigan", "University of Waterloo", "Vanderbilt University", "Carnegie Mellon University", "New York University", "University of Toronto", "UT Austin", "McMaster University", "Western University", "Queen's University"],
} as const;

/* The hero's film: 28 silent seconds of the demo workspace, one thing at a time, with its captions drawn
   in. It plays by itself and loops; "Full screen" opens the same file larger, with controls. To ship a
   new cut, replace coppice-loop.mp4 and its first frame, poster-film.webp. The launch film with the
   voice (coppice-launch.mp4) is kept beside it and isn't used on the site: it shows older screens. */
export const DEMO = {
  label: "A short silent film of Coppice: a shared sheet becomes a board, a company is claimed, an email is drafted and checked, and follow-ups come back on their day.",
  watch: "Full screen",
  play: "Play",
  pause: "Pause",
  title: "Coppice in 28 seconds",
  close: "Close",
  src: "/video/coppice-loop.mp4",
  poster: picture(filmPoster),
} as const;
