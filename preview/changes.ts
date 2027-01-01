// Everything that changed, one entry each, in the order the red tags number them. /changes, the red
// outlines and the walk through the pages all read this list. How to add to it: preview/README.md.

export type ChangeKind = "new" | "changed" | "behind the scenes";
// Which throwaway club shows an entry best (/preview-start).
export type Club = "busy" | "empty" | "samples" | "demo";
// Which company page to open for an entry on one: a company you hold (the default), a committed one, the
// half of a look-alike pair, or one with no follow-up date.
export type CompanyKind = "yours" | "closed" | "duplicate" | "undated";

export type Change = {
  id: string;
  area: string;
  // The page it is on, as a pattern: "/[workspaceId]/board". Null when it has no page.
  route: string | null;
  // What to outline. Any element that matches, now or later. Null for what can't be seen.
  selector: string | null;
  title: string;
  detail: string;
  kind: ChangeKind;
  // Added to the address when it is opened from a link: "?list=1".
  open?: string;
  company?: CompanyKind;
  club?: Club;
  // Pressed in order to show it. Only things that open something, never one that saves real work. The
  // word "sheet" chooses the practice sheet on the Import page.
  click?: string[];
  // Gets its own stop on the walk, which presses `click` by itself.
  walk?: true;
  // Also outlined on every other page of a club, when it turns up there: dialogs, short messages.
  everywhere?: true;
  // What to do when opening the page isn't enough, in words.
  reach?: string;
};

type Common = Partial<Omit<Change, "id" | "area" | "kind">>;
type Rest = Pick<Change, "title" | "detail"> & Common;

const HOME = "/[workspaceId]";
const COMPANY = "/[workspaceId]/companies/[companyId]";
const SETTINGS = "/[workspaceId]/settings";
const IMPORT = "/[workspaceId]/import";
const CAPSULE = "/[workspaceId]/capsule";
const ASK = "/[workspaceId]/ask";
const STATS = "/[workspaceId]/stats";

// The entries of one area; `common` is what most of them share.
function area(name: string, common: Common, entries: ({ id: string; kind: ChangeKind } & Rest)[]): Change[] {
  return entries.map((e) => ({ route: null, selector: null, ...common, ...e, area: name }));
}

const TO_STEP = (n: number) => [`.lg-cap-steps li:nth-child(${n}) button`];

export const CHANGES: Change[] = [
  ...area("Landing page", { route: "/", club: "demo" }, [
    { id: "land-video", kind: "changed", selector: ".ld-vid", title: "Video plays by itself (your note 6)", detail: "A new silent 28 second film of the app as it is today. It starts as the page opens. Full screen plays it bigger." },
    { id: "land-demo", kind: "changed", selector: ".ld-hero-copy .ld-cta-demo", title: "No more “Back to the demo”", detail: "It says “Try the demo workspace”, for everyone." },
    { id: "land-terms", kind: "changed", selector: ".ld-hero-copy .ld-micro", title: "Small print (your note 2)", detail: "“The demo needs no sign-up” is gone and the text is smaller." },
    { id: "land-dock", kind: "changed", selector: ".ld-proof-icons", title: "Works with your AI agents", detail: "The mark you point at grows. The ones at the far end keep their size.", reach: "Move the mouse over the marks." },
    { id: "land-schools", kind: "new", selector: ".ld-marquee", title: "Four more schools (your note 7)", detail: "UT Austin, McMaster, Western and Queen's." },
    { id: "land-why", kind: "changed", selector: ".ld-gaps", title: "Problem, then the fix (your note 8)", detail: "Three rows from a messy sheet, each joined to the part of Coppice that fixes it. The three text blurbs are gone." },
    { id: "land-sheet", kind: "changed", selector: "#sheet-title", title: "Headline over it (your note 9)", detail: "Says the problem and the answer in one line." },
    { id: "land-seasons", kind: "changed", selector: "#how", title: "How it works", detail: "Shorter words. On a phone each step now has its picture right under it." },
    { id: "land-app-head", kind: "changed", selector: ".ld-screens-head", title: "The app, intro (your note 12)", detail: "The line about a made-up race car club is gone, along with the captions under every picture." },
    { id: "land-board", kind: "changed", selector: ".ld-show-board", title: "Board (your note 14)", detail: "One move at a time: a card is claimed, then you see what happens when a teammate already has it." },
    { id: "land-drafts", kind: "changed", selector: ".ld-show-draft", title: "Emails (your note 15)", detail: "One email writes itself, one line gets flagged and fixed. Press the asterisk for the note about AI." },
    { id: "land-ask", kind: "changed", selector: ".ld-show-ask", title: "Ask Coppice (your note 16)", detail: "Explained as a chatbot that already knows your sponsor list. Press a question to see the answer." },
    { id: "land-capsule", kind: "changed", selector: ".ld-cap", title: "Time Capsule (your note 17)", detail: "The year plays back card by card, with the numbers and charts moving. It was three still pictures." },
    { id: "land-try", kind: "changed", selector: ".ld-screens-try", title: "Demo button (your note 13)", detail: "Same fix as the top: no “Back”." },
    { id: "land-features", kind: "changed", selector: ".ld-features", title: "Features (your note 18)", detail: "New title, a small drawing for each one, and one plain line each. Nothing to unfold." },
    { id: "land-agents", kind: "changed", selector: "#agents", title: "Your agents (your note 19)", detail: "Shows one message to an agent and what it does in Coppice, in plain words." },
    { id: "land-philo", kind: "new", selector: ".ld-philo", title: "Design philosophy (your note 19)", detail: "Now a full-width section: AI proposes, a person decides, with a card being stamped." },
    { id: "land-trust", kind: "changed", selector: ".ld-trust-list", title: "Trust list (your note 20)", detail: "No provider names, no free tiers. Just what happens to your data." },
    { id: "land-start", kind: "changed", selector: ".ld-start-steps", title: "Setup steps (your note 21)", detail: "Fewer words in each step." },
    { id: "land-faq", kind: "changed", selector: ".ld-faq", title: "Questions (your note 22)", detail: "Eight short ones a club would ask before trying it." },
    { id: "land-final", kind: "changed", selector: ".ld-final-copy", title: "Last call (your note 23)", detail: "“Start with the sheet you already have.”" },
  ]),
  ...area("Sign in and privacy", {}, [
    { id: "signin-sub", kind: "changed", selector: ".lg-auth-sub", title: "Sign-in line", detail: "Says what you get, in one sentence.", route: "/signin", club: "demo" },
    { id: "signin-demo", kind: "changed", selector: ".lg-auth-try", title: "Demo button", detail: "Same wording fix as the landing page.", route: "/signin", club: "demo" },
    { id: "privacy-text", kind: "changed", selector: "main h1", title: "Privacy page", detail: "AI providers are named here once and nowhere else a visitor reads. The law-style detail stays folded by feature.", route: "/privacy" },
  ]),
  ...area("First run and demo", { route: HOME, club: "demo" }, [
    { id: "demo-strip", kind: "changed", selector: ".lg-demo-strip", title: "Demo bar", detail: "“Demo. Nothing here is kept.” and a sign-in button." },
    { id: "demo-welcome", kind: "changed", selector: ".lg-tour-welcome", title: "Demo welcome", detail: "Two short sentences and two buttons.", reach: "Shows when you open the demo from the landing page.", route: null },
    { id: "first-page", kind: "changed", selector: ".lg-firstrun", title: "First page of a new club", detail: "Two steps with one line each.", club: "empty", click: [".lg-tour-welcome .lg-tour-quiet"], walk: true },
    { id: "tour-card", kind: "changed", selector: '.lg-tour-card:not([data-kind="done"])', title: "Tour cards", detail: "Shorter on every step, and the repeated tips are gone.", click: [".lg-tour-pill", ".lg-tour-welcome .lg-btn:not(.lg-tour-quiet)"], reach: "Press Tour, then start it." },
  ]),
  ...area("Queue and company page", { route: HOME, club: "busy" }, [
    { id: "queue-head", kind: "changed", selector: ".lg-pagehead", title: "Queue", detail: "The explaining text is gone from the top and from each section." },
    { id: "queue-owner", kind: "changed", selector: "#needs-owner", title: "Needs an owner", detail: "One short line says why these are here." },
    { id: "queue-brief", kind: "changed", selector: ".lg-wbrief", title: "Monday brief", detail: "Short status lines while it writes." },
    { id: "co-claim", kind: "changed", selector: ".lg-ticket, .lg-claim", title: "Claim button", detail: "The biggest button on a free company, with one line on what comes next.", route: COMPANY },
    { id: "draft-head", kind: "changed", selector: "#draft-email", title: "Draft an email", detail: "One sentence says what you get. Cost, samples and AI notes no longer crowd the form.", route: COMPANY, club: "demo" },
    { id: "draft-check", kind: "changed", selector: ".lg-cc-part", title: "Fact check", detail: "The flagged line is shown once, with why. A clean email just says “Nothing flagged”.", route: COMPANY, club: "demo", click: ["#draft-email button[type=submit]"], walk: true },
    { id: "add-head", kind: "changed", selector: ".lg-pagehead", title: "Add a company", detail: "No intro text over a form that explains itself.", route: "/[workspaceId]/companies/new" },
  ]),
  ...area("Import", { route: IMPORT, club: "samples" }, [
    { id: "imp-head", kind: "changed", selector: ".lg-pagehead", title: "Import", detail: "One line: upload your spreadsheet, or paste it in." },
    { id: "imp-notes", kind: "changed", selector: ".lg-smart-say", title: "Read my messy notes", detail: "Shows what it does with a real example in place of a description.", click: ["sheet"], reach: "Needs an AI key, which this copy may not have.", route: null },
  ]),
  ...area("Ask Coppice", { route: ASK, club: "demo" }, [
    { id: "ask-head", kind: "changed", selector: ".lg-pagehead", title: "Ask Coppice", detail: "“The chatbot that knows all your sponsors.”" },
    { id: "ask-starters", kind: "changed", selector: ".lg-askstarter", title: "Questions to start with", detail: "Just the question. The captions under each are gone." },
    { id: "ask-reply", kind: "changed", selector: ".lg-askreply", title: "Answers", detail: "A list opens with the count, such as how many are overdue and how many are free to claim.", click: [".lg-askstarter"], walk: true },
    { id: "ask-empty", kind: "changed", selector: ".lg-blank-preview", title: "Ask with AI off", detail: "Says what it is and shows a picture.", club: "samples" },
  ]),
  ...area("Stats", { route: STATS, club: "busy" }, [
    { id: "stats-winner", kind: "new", selector: ".lg-winner", title: "The winner, first", detail: "The best email and its reply rate in big type, with a bar for each of the others." },
    { id: "stats-math", kind: "changed", selector: "#math, .lg-stats-more:has(#math)", title: "See the math", detail: "The table, ranges and rules are folded here for whoever wants them." },
    { id: "stats-words", kind: "changed", selector: ".lg-explain", title: "What this means", detail: "One button, one line.", club: "demo" },
    { id: "stats-lab", kind: "new", selector: ".lg-lab-start", title: "Start a test", detail: "Template Lab has its own start button. You used to have to find it in a menu.", club: "demo" },
  ]),
  ...area("Time Capsule", { route: CAPSULE, club: "busy" }, [
    { id: "cap-hero", kind: "new", selector: ".lg-cap-deck", title: "Your year, played back", detail: "Real cards from your year, fanned out next to one gold button." },
    { id: "cap-recap", kind: "changed", selector: ".lg-recap", title: "The recap", detail: "Plain sentences, and ties are named fairly.", reach: "Press “Open your year”.", route: null },
    { id: "cap-steps", kind: "changed", selector: ".lg-cap-steps", title: "Handoff steps", detail: "The later steps stay locked until there are cards to review." },
    { id: "cap-leaving", kind: "changed", selector: '.lg-cap-step[data-step="leaving"]', title: "Who is leaving", detail: "One line of help. It was a paragraph.", click: TO_STEP(1) },
  ]),
  ...area("Fact sheet and Settings", { route: "/[workspaceId]/facts", club: "busy" }, [
    { id: "facts-head", kind: "changed", selector: ".lg-pagehead", title: "Fact sheet", detail: "“What sponsors should know about your club.”" },
    { id: "set-head", kind: "changed", selector: ".lg-set-note", title: "Settings", detail: "Each setting has one short line. The long AI and agent texts are cut or folded.", route: SETTINGS },
    { id: "set-agents", kind: "changed", selector: "#mcp", title: "Agents", detail: "What an agent can and can't do, in two lines. Technical details moved behind “For developers”.", route: SETTINGS },
  ]),
];
