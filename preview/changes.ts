// Everything that changed, one entry each, in the order the red tags number them. /changes, the red
// outlines and the walk through the pages all read this list. How to add to it: preview/README.md.

export type ChangeKind = "new" | "changed" | "behind the scenes";
// Which throwaway club shows an entry best (/preview-start).
export type Club = "busy" | "empty" | "demo";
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
  // Pressed in order to show it. Only things that open something, never one that saves.
  click?: string[];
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
const BOARD = "/[workspaceId]/board";
const WORKSPACES = "/workspaces";

// The entries of one area; `common` is what most of them share.
function area(name: string, common: Common, entries: ({ id: string; kind: ChangeKind } & Rest)[]): Change[] {
  return entries.map((e) => ({ route: null, selector: null, ...common, ...e, area: name }));
}

const PRACTICE = "Choose the practice sheet from the start page.";
const TO_STEP = (n: number) => [`.lg-cap-steps li:nth-child(${n}) button`];

export const CHANGES: Change[] = [
  ...area("Landing page", { route: "/" }, [
    { id: "land-nav", kind: "changed", selector: ".ld-nav-links", title: "Menu in a new order", detail: "How it works, The app, Features, Your agents, FAQ.", reach: "On a phone, open the menu first." },
    { id: "land-menu", kind: "changed", selector: ".ld-nav-menu-btn", title: "Phone menu", detail: "Opening it moves the keyboard into the menu, and the page behind stays still.", reach: "Phone width only." },
    { id: "land-video", kind: "new", selector: ".ld-vid", title: "Captions on the launch video", detail: "Choose them in the player. The poster picture only loads when the video is opened." },
    { id: "land-why", kind: "new", selector: "#why", title: "What goes wrong in a shared sheet", detail: "A new section right after the top: the problems, three answers, and how to bring your sheet." },
    { id: "land-seasons", kind: "changed", selector: "#how", title: "A year in Coppice", detail: "Each season stays on screen longer and nothing jumps. Tablets and phones get a plain, still version." },
    { id: "land-seasons-tabs", kind: "changed", selector: ".ld-season-tabs", title: "Season tabs", detail: "A tab now lands on the finished picture instead of halfway through the drawing.", reach: "Wide screens only." },
    { id: "land-app-head", kind: "changed", selector: ".ld-screens-head", title: "The app, shorter intro", detail: "Less to read before the pictures." },
    { id: "land-board-phone", kind: "changed", selector: ".ld-screen-board", title: "Board picture", detail: "On a phone it is shown larger and scrolls sideways in its frame." },
    { id: "land-drafts", kind: "new", selector: ".ld-screen-drafts", title: "Drafts pictures", detail: "New readable pictures of one draft and its fact check." },
    { id: "land-ask", kind: "new", selector: ".ld-screen-ask", title: "Ask Coppice picture", detail: "A new readable picture, with a note that it uses the optional AI." },
    { id: "land-capsule", kind: "changed", selector: ".ld-screen-capsule", title: "Time Capsule cards", detail: "They have their own row now." },
    { id: "land-features", kind: "changed", selector: ".ld-features", title: "Feature list", detail: "An opened feature takes the full row, AI ones are tagged optional, and agents are tagged off by default.", click: [".ld-more-toggle[aria-expanded=false]"], reach: "Folded until you open the full list." },
    { id: "land-agents", kind: "changed", selector: "#agents", title: "Your agents", detail: "New headline and text: optional, and off until you switch it on. Three slogans became one statement." },
    { id: "land-trust", kind: "changed", selector: ".ld-trust-list", title: "Trust list", detail: "The line about AI is shorter." },
    { id: "land-start", kind: "changed", selector: ".ld-start-steps", title: "Setup steps", detail: "Say that you can paste cells as well as use a file." },
    { id: "land-faq", kind: "changed", selector: ".ld-faq", title: "Questions", detail: "“Is Coppice free?” now says why." },
    { id: "land-foot", kind: "changed", selector: ".ld-foot-small", title: "Footer year", detail: "Always the current year." },
  ]),
  ...area("Sign in, legal and agent pages", {}, [
    { id: "signin-demo", kind: "new", route: "/signin", selector: ".lg-auth-try", title: "Back to the demo", detail: "Someone in the demo who opens the sign-in page can go straight back to it.", club: "demo", reach: "A full account is sent on to its club from here." },
    { id: "signin-deleted", kind: "new", route: "/signin", open: "?deleted=1", selector: ".lg-auth-who[role=status]", title: "Account deleted message", detail: "After deleting your account, the sign-in page confirms it.", reach: "Shows when signed out." },
    { id: "privacy-text", kind: "changed", route: "/privacy", selector: "main h1", title: "Privacy page", detail: "Covers export, deleting your account, the seven days to restore a club, and says “agents” throughout." },
    { id: "agent-text", kind: "changed", route: "/agent", selector: ".ag-h1", title: "Agent mode page", detail: "Says “agents” throughout, and lists 51 tools now that permanent delete is gone." },
    { id: "consent-short", kind: "changed", route: "/oauth/consent", selector: ".lg-consent-scopes", title: "Allow an agent: four short points", detail: "What the agent asks for in four lines, with Allow right after.", club: "busy" },
    { id: "consent-full", kind: "changed", route: "/oauth/consent", selector: ".lg-consent-full", title: "Allow an agent: the full list", detail: "Every permission in full, folded below the buttons.", club: "busy" },
    { id: "meta-titles", kind: "behind the scenes", title: "Page titles and link previews", detail: "A shorter main title, and Privacy, Terms and Agent mode have their own title when shared." },
  ]),
  ...area("Your clubs page", { route: WORKSPACES, open: "?list=1" }, [
    { id: "ws-restore", kind: "new", selector: '.lg-wssect[data-part="deleted"]', title: "Restore a deleted club", detail: "For seven days after deleting a club, any of its owners can bring it back.", club: "busy" },
    { id: "ws-delete-account", kind: "new", selector: '.lg-wssect[data-part="account"]', title: "Delete my account", detail: "Here too, for people who belong to no club.", club: "busy" },
    { id: "ws-focus", kind: "changed", selector: ".lg-createform", title: "Welcome page", detail: "The club name is ready to type in when you arrive, and the time zone is guessed from your browser.", reach: "Open “New workspace”." },
  ]),
  ...area("First run and tour", { route: HOME, club: "empty" }, [
    { id: "first-page", kind: "changed", selector: ".lg-firstrun", title: "First page of a new club", detail: "Two steps in plain words. Importing and adding by hand both sit in step 1.", reach: "Skip the tour first." },
    { id: "first-acts", kind: "changed", selector: ".lg-firstrun-acts", title: "First buttons", detail: "Import your list, or add one company by hand.", reach: "Skip the tour first." },
    { id: "first-samples", kind: "changed", selector: ".lg-qsamples", title: "Sample companies", detail: "Three of the ten arrive as yours and due, so the queue has something to do.", reach: "In the welcome card, press “Load 10 samples and start”." },
    { id: "first-setup", kind: "changed", selector: ".lg-setup", title: "Finish setting up", detail: "Stays until five real companies are in and an officer is invited, or you hide it. Samples don't count.", reach: "Load the samples, then stop the tour." },
    { id: "tour-card", kind: "changed", selector: '.lg-tour-card:not([data-kind="done"])', title: "Tour cards", detail: "On another page the card shows at once with a button to go back, “Your turn” only shows when there is something to do, and Stop is always there.", reach: "Start the tour from the welcome card." },
    { id: "tour-last", kind: "changed", selector: '.lg-tour-card[data-kind="done"]', title: "Last tour card", detail: "With only samples in, it points an owner at importing their list and inviting officers.", reach: "Finish the tour." },
    { id: "tour-pill", kind: "changed", selector: ".lg-tour-pill[data-quiet]", title: "Tour button", detail: "No longer cut off in the phone header.", reach: "Skip the tour first." },
    { id: "demo-tidy", kind: "changed", selector: ".lg-demo-strip", title: "Demo club tidied", detail: "No Smart import card in its AI tour and no “Switch workspace” in its menus, since neither can work there.", club: "demo" },
  ]),
  ...area("Queue", { route: HOME, club: "busy" }, [
    { id: "queue-head", kind: "changed", selector: ".lg-pagehead", title: "Count beside Queue", detail: "Counts only what you can act on." },
    { id: "queue-others", kind: "new", selector: ".lg-qothers", title: "Other people's follow-ups", detail: "When nothing is due for you, one line says how many follow-ups others hold.", reach: "Shows when nothing is due for you." },
    { id: "queue-brief", kind: "changed", selector: ".lg-wbrief", title: "Monday brief", detail: "Loads after the list and holds its place, so nothing jumps. Its foot says whether AI wrote it." },
    { id: "queue-claim", kind: "changed", selector: ".lg-qact", title: "Claim and log", detail: "Claim turns into “Log outreach” at once, and goes back with the reason if someone else got there first." },
    { id: "queue-form", kind: "changed", selector: ".lg-qlogpanel", title: "Log form in the queue", detail: "One Cancel button; the second Close is gone.", click: [".lg-qlog[aria-expanded=false]"], reach: "Press “Log outreach” on one of your rows." },
    { id: "queue-later", kind: "changed", selector: ".lg-qlater-list", title: "Not due yet", detail: "In date order, with companies that have no date first." },
    { id: "queue-due", kind: "changed", selector: ".lg-qlater-due", title: "Dates with a year", detail: "A date says its year when it is not this year or is over half a year away. “Set a follow-up” opens the calendar." },
  ]),
  ...area("Search, menus and messages", { route: BOARD, club: "busy" }, [
    { id: "nav-lit", kind: "changed", selector: ".lg-spine .lg-tab[data-lit], .lg-tabbar-item[aria-current]", title: "Lit tab", detail: "After the browser's Back, the lit tab is the page on screen. Adding a company lights the list you came from." },
    { id: "search", kind: "changed", selector: ".lg-pal-card", title: "Search", detail: "Finds contacts by name or email, and Enter opens the page when no company matches.", click: [".lg-searchbar, [data-tour=search-tab]"], reach: "Press / or the search box." },
    { id: "dialogs", kind: "changed", everywhere: true, selector: ".lg-dialog", title: "Question boxes", detail: "One question as the headline, the detail as plain text, and long names wrap.", reach: "Shows when something asks you to confirm, such as moving a company to Declined." },
    { id: "toasts", kind: "changed", everywhere: true, selector: ".lg-note", title: "Short messages", detail: "A shadow lifts them off the text behind.", reach: "Shows after you save something." },
  ]),
  ...area("Board", { route: BOARD, club: "busy" }, [
    { id: "board-claim", kind: "changed", selector: ".lg-slip-claim", title: "Claim on a card", detail: "Shows “You” at once, and goes back with the reason if someone else got there first." },
    { id: "board-due", kind: "changed", selector: ".lg-slip-due", title: "Dates on cards", detail: "Say the year when it helps, and follow the club's time zone." },
    { id: "board-more", kind: "changed", selector: ".lg-morelink", title: "Long columns", detail: "Start with 25 companies, then 50, 100, 150 and 200, so the board opens faster." },
  ]),
  ...area("Company page", { route: COMPANY, club: "busy" }, [
    { id: "co-follow", kind: "new", selector: ".lg-cofollow-btn", title: "Change the follow-up date", detail: "The date is a button that opens a calendar. Changing it logs no outreach." },
    { id: "co-undated", kind: "new", company: "undated", selector: '.lg-cofollow-btn[data-level="none"]', title: "Set a follow-up", detail: "A company with no date offers to set one." },
    { id: "co-name", kind: "changed", selector: ".lg-coname", title: "Company name", detail: "The tails of y and g are no longer cut off." },
    { id: "co-duplicate", kind: "new", company: "duplicate", selector: ".lg-coline .lg-duptag", title: "Possible duplicate", detail: "The page names the company it looks like." },
    { id: "co-ticket", kind: "changed", selector: ".lg-ticket", title: "Claim strip", detail: "Shows the time a claim ends on its last day, and the new holder at once when your outreach is refused." },
    { id: "co-closed", kind: "new", company: "closed", selector: ".lg-closedcard", title: "Committed and Declined", detail: "Who closed it, when, and a Reopen button." },
    { id: "co-note", kind: "new", selector: ".lg-keptnote", title: "Your note is kept", detail: "A note you typed survives losing the claim, with Copy and Discard.", reach: "Shows when someone else takes the company while you are writing." },
    { id: "co-template", kind: "changed", selector: ".lg-tplpick", title: "Used a template", detail: "The picked template shows with the real names filled in and can be copied. With several contacts you choose who it greets.", click: [".lg-tpldisc:not([open]) > summary"], reach: "Open “Used a template?” in the log form." },
    { id: "co-when", kind: "changed", selector: ".lg-followon", title: "Follow-up line in the log form", detail: "Says the date your choice lands on, with the year when it helps." },
    { id: "co-dates", kind: "changed", selector: ".lg-entrydate", title: "Outreach dates", detail: "A date with a year wraps on a phone instead of running into the name." },
    { id: "co-contacts", kind: "changed", selector: ".lg-co-contacts", title: "Contacts", detail: "The same email twice on one company is refused, and an empty name has its own message." },
    { id: "co-reply", kind: "changed", selector: ".lg-replyask-body", title: "Did they reply?", detail: "A clearer question with readable text.", reach: "Shows when you move a company to Replied with no reply marked." },
    { id: "add-errors", kind: "changed", route: "/[workspaceId]/companies/new", selector: ".lg-newform", title: "Add a company", detail: "Every wrong field is marked at once. A club can hold 10,000 companies." },
  ]),
  ...area("AI drafts", { route: COMPANY, club: "busy" }, [
    { id: "draft-head", kind: "changed", selector: ".lg-draftpanel .lg-draft-head", title: "What a draft costs", detail: "Says it uses 2 credits and how many are left for 30 days.", reach: "Needs AI on." },
    { id: "draft-note", kind: "changed", selector: ".lg-draftnote", title: "Note for the draft", detail: "Says the text goes to an AI provider.", reach: "Needs AI on." },
    { id: "draft-wait", kind: "new", selector: ".lg-aiwait", title: "Stop waiting", detail: "The waiting line changes as time passes, and you can stop waiting. A finished draft still turns up.", reach: "Press “Draft” and watch." },
    { id: "draft-letter", kind: "changed", selector: ".lg-letter:not(.lg-letter-wait)", title: "How a draft reads", detail: "Greeting, short paragraphs and sign-off on their own lines, and the company is always named. Drafts show first; the fact check follows.", reach: "Make a draft. The demo club has sample ones." },
    { id: "draft-check", kind: "changed", selector: ".lg-cc-part", title: "Fact check", detail: "In the demo, edited text is never approved and the check says it is a sample.", club: "demo", reach: "Make a draft in the demo club." },
    { id: "demo-sample", kind: "new", selector: ".lg-demoai", title: "Sample AI output", detail: "Every AI screen in the demo says its text is a sample.", club: "demo" },
  ]),
  ...area("Import", { route: IMPORT, club: "empty", reach: PRACTICE }, [
    { id: "imp-header", kind: "new", selector: ".lg-imphead", title: "Finds your column names", detail: "Skips a title row, says which row it read and what it left out, and lets you pick another." },
    { id: "imp-columns", kind: "changed", selector: ".lg-colsrow", title: "Wide sheets work", detail: "Sheets with eight or more columns used to be refused. Empty columns at the end are ignored." },
    { id: "imp-status", kind: "changed", selector: ".lg-impextra", title: "Your status column", detail: "More wordings are understood, and a value it doesn't know asks you to choose." },
    { id: "imp-follow", kind: "changed", selector: ".lg-impfollow", title: "When they come back", detail: "Asks when companies you already emailed should return to the queue.", reach: `${PRACTICE} Shows once a status means Contacted.` },
    { id: "imp-odd", kind: "new", selector: ".lg-malformed", title: "Rows that are not companies", detail: "Totals, repeated headings and your own club's name are listed and skipped unless you choose them." },
    { id: "imp-checks", kind: "new", selector: ".lg-importchecks", title: "What holds the Import button", detail: "Lists what is left to decide, with a link to each." },
    { id: "imp-result", kind: "changed", selector: ".lg-importdone-what", title: "Import finished", detail: "One plain line for each outcome: coming back and when, fresh leads, committed or declined.", reach: `${PRACTICE} Then finish the import.` },
    { id: "imp-lists", kind: "changed", selector: ".lg-resultlists", title: "Worth a look", detail: "Bad emails and websites are kept in the notes and listed. They no longer stop the row.", reach: `${PRACTICE} Then finish the import.` },
    { id: "imp-smart", kind: "changed", selector: ".lg-smart-cost", title: "Smart import, before you tick", detail: "Says what goes to the AI and what it uses. Committed rows now come in as In conversation.", club: "busy", reach: `${PRACTICE} Then switch Smart import on. Needs AI on.` },
    { id: "imp-limits", kind: "behind the scenes", route: null, reach: undefined, title: "Safe import files", detail: "A hostile file can't freeze the server, a broken quote names the company it is on, and the rows-to-fix file can't run formulas." },
  ]),
  ...area("Ask Coppice", { route: ASK, club: "demo" }, [
    { id: "ask-wait", kind: "new", selector: ".lg-askturn .lg-aiwait", title: "Stop waiting", detail: "The waiting text changes, and you can stop waiting.", reach: "Shows while an answer is on its way." },
    { id: "ask-reply", kind: "changed", selector: ".lg-askreply", title: "Answers", detail: "A plan opens with one line. In the demo, a question it can't take says the demo answers a fixed set.", reach: "Ask something, or press a suggestion." },
    { id: "ask-sorted", kind: "changed", selector: ".lg-askans", title: "Lists in answers", detail: "“Sorted by most overdue” no longer shows on lists with no dates.", reach: "Ask something, or press a suggestion." },
    { id: "ask-off", kind: "changed", selector: ".lg-blank-shot", title: "Ask with AI off", detail: "The empty page shows the new, readable picture.", club: "empty" },
  ]),
  ...area("Stats", { route: STATS, club: "busy" }, [
    { id: "stats-verdict", kind: "changed", selector: ".lg-verdict", title: "Best and worst", detail: "Says why there is no clear best or worst, and chances are worded plainly." },
    { id: "stats-rating", kind: "changed", selector: ".lg-c-standing", title: "Rating column", detail: "“Rated” became “Enough sends”.", reach: "Wide screens only." },
    { id: "stats-words", kind: "changed", selector: ".lg-explain", title: "In plain words", detail: "Says when AI wrote it and who asked, and you can stop waiting.", reach: "Needs AI on." },
    { id: "stats-missing", kind: "changed", selector: ".lg-stats-more:has(.lg-gaps)", title: "Missing data", detail: "No longer counts the same sends twice." },
  ]),
  ...area("Time Capsule", { route: CAPSULE, club: "busy" }, [
    { id: "cap-leaving", kind: "changed", selector: '.lg-cap-step[data-step="leaving"]', title: "Who is leaving", detail: "Counts and releases only claims that are still running.", click: TO_STEP(1) },
    { id: "cap-progress", kind: "changed", selector: ".lg-cap-progress", title: "Reading progress", detail: "Counted in companies, with a Pause button, and the intro matches your AI setting.", club: "demo", reach: "Start the handoff and let it read the cards." },
    { id: "cap-review", kind: "changed", selector: '.lg-cap-step[data-step="review"] .lg-cap-actionrow', title: "Approve all asks first", detail: "It is the quieter button until one card is decided, and says approval can't be undone.", click: TO_STEP(3) },
    { id: "cap-quote", kind: "changed", selector: ".lg-cap-quote", title: "Quotes on cards", detail: "A point that equals its quote is shown once.", club: "demo", reach: "Start the handoff in the demo club and read the cards." },
    { id: "cap-calendar", kind: "changed", selector: ".lg-cap-calrow", title: "Re-contact calendar", detail: "Proposals come first. One later than the date already set is left out, with “Use it”.", click: TO_STEP(5) },
    { id: "cap-publish", kind: "changed", selector: ".lg-cap-summary", title: "Publish", detail: "Counts only the dates that are really on companies.", click: TO_STEP(6) },
    { id: "cap-archive", kind: "changed", selector: '[data-tour="capsule-ask"]', title: "Ask the Archive", detail: "You can stop waiting, and notes are ranked by the rarest word you asked about.", reach: "Needs a published capsule and AI on." },
  ]),
  ...area("Fact sheet", { route: "/[workspaceId]/facts" }, [
    { id: "facts-off", kind: "changed", selector: ".lg-packetoff, .lg-page-facts .lg-hint", title: "Fact sheet", detail: "With AI off it says drafting is off. In the demo it explains why there is no upload.", club: "demo" },
  ]),
  ...area("Settings", { route: SETTINGS, club: "busy" }, [
    { id: "set-members", kind: "changed", selector: "#members .lg-mrow", title: "Members", detail: "Making an owner an officer asks first. The longest-standing owner can't be removed by the others, and the menu says why." },
    { id: "set-agents", kind: "changed", selector: "#agents .lg-agents-head, #agents .lg-agents-lead", title: "Agents", detail: "One sentence says it is off, and the slogan is gone." },
    { id: "set-agents-example", kind: "changed", selector: ".lg-agents-example-cap", title: "Example chat", detail: "Labelled as an example with made-up companies." },
    { id: "set-agents-access", kind: "changed", selector: ".lg-agents-access", title: "What agents can't do", detail: "Agents can't delete contacts, facts or packets any more." },
    { id: "set-ai", kind: "changed", selector: "#ai", title: "AI features", detail: "Turning AI on asks first, and used-up credits are worded plainly." },
    { id: "set-templates", kind: "changed", selector: "#templates", title: "Templates", detail: "The section stays open after you add one." },
    { id: "set-stepper", kind: "changed", selector: ".lg-stepper", title: "Number pickers", detail: "A refusal shows under the number instead of inside it." },
    { id: "set-zone", kind: "new", selector: "#time-zone", title: "Time zone", detail: "Owners choose the club's time zone. Every date, due day and brief follows it." },
    { id: "set-export", kind: "new", selector: "#export", title: "Export your data", detail: "Download companies, contacts and outreach as CSV files." },
    { id: "set-danger", kind: "changed", selector: "#workspace", title: "Delete the workspace", detail: "Says it can be restored for seven days." },
    { id: "set-account", kind: "new", selector: "#account", title: "Delete your account", detail: "Refuses if you are a club's only owner, and names the club." },
  ]),
  ...area("Speed", {}, [
    { id: "speed-tabs", kind: "behind the scenes", title: "Tabs open at once", detail: "A page you have visited opens instantly, and pointing at a link loads its page ahead." },
    { id: "speed-fresh", kind: "behind the scenes", title: "Pages keep themselves fresh", detail: "Queue, board and company pages refresh when you come back to the tab and every minute in use." },
    { id: "speed-reads", kind: "behind the scenes", title: "Fewer database reads", detail: "Who you are, your club and the board year are read once per page." },
    { id: "speed-files", kind: "behind the scenes", title: "Pictures and video are kept", detail: "The landing page's pictures are kept for a year, video and icons for an hour." },
    { id: "speed-ai", kind: "behind the scenes", title: "AI time limits", detail: "Each AI call has one time limit, and the fact check no longer blocks claiming or logging." },
    { id: "speed-demo", kind: "behind the scenes", title: "The demo opens faster", detail: "Claims are made in one go and clean-up runs after the visitor has their answer." },
  ]),
  ...area("Security and data", {}, [
    { id: "sec-rls", kind: "behind the scenes", title: "Database locks on sign-in tables", detail: "18 tables for sign-in, membership and counters now have row-level security." },
    { id: "sec-tokens", kind: "behind the scenes", title: "Google tokens encrypted", detail: "They are stored encrypted." },
    { id: "sec-limits", kind: "behind the scenes", title: "Limits on saving", detail: "A write limit for each person and 10,000 companies for each club, each with a clear message." },
    { id: "sec-pdf", kind: "behind the scenes", title: "PDFs read apart", detail: "An uploaded packet is read in its own worker with time and memory limits." },
    { id: "sec-ai-share", kind: "behind the scenes", title: "AI shared fairly", detail: "Past half of the day's AI calls, a club that used a tenth of them waits." },
    { id: "sec-agents", kind: "behind the scenes", title: "Agents held back", detail: "An agent stuck in a loop is told to wait, and agents have no permanent delete. Their import tools return rows to check." },
    { id: "sec-claims", kind: "behind the scenes", title: "Claims never get shorter", detail: "Logging or renewing can only keep or extend a claim." },
    { id: "sec-signout", kind: "behind the scenes", title: "Signing out clears the tab", detail: "Kept notes and pages are removed from the browser." },
    { id: "sec-removed", kind: "behind the scenes", title: "Removed from a club", detail: "Someone removed while a page is open is told so and gets their note back." },
    { id: "sec-cron", kind: "behind the scenes", title: "Daily clean-up", detail: "Also removes old demo clubs, expired sign-ins, unused agents and clubs deleted over seven days ago." },
    { id: "sec-404", kind: "behind the scenes", title: "Real “not found” answers", detail: "Made-up addresses answer 404, and /skills goes to its list." },
  ]),
];
