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
const BOARD = "/[workspaceId]/board";
const WORKSPACES = "/workspaces";

// The entries of one area; `common` is what most of them share.
function area(name: string, common: Common, entries: ({ id: string; kind: ChangeKind } & Rest)[]): Change[] {
  return entries.map((e) => ({ route: null, selector: null, ...common, ...e, area: name }));
}

const TO_STEP = (n: number) => [`.lg-cap-steps li:nth-child(${n}) button`];

export const CHANGES: Change[] = [
  ...area("Landing page", { route: "/", club: "demo" }, [
    { id: "land-google", kind: "changed", selector: ".ld-hero-copy .ld-cta-row .lg-btn-primary", title: "Sign in with Google", detail: "The main button goes straight to Google. It used to open the sign-in page first.", reach: "Google sign-in doesn't work on this review copy." },
    { id: "land-terms", kind: "new", selector: ".ld-hero-copy .ld-micro", title: "Terms under the button", detail: "Links to the terms and privacy page now that the button skips the sign-in page." },
    { id: "land-nav", kind: "changed", selector: ".ld-nav-links", title: "Menu in a new order", detail: "How it works, The app, Features, Your agents, FAQ.", reach: "On a phone, open the menu first." },
    { id: "land-menu", kind: "changed", selector: ".ld-nav-menu-btn", title: "Phone menu", detail: "Opening it moves the keyboard into the menu, and the page behind stays still.", reach: "Phone width only." },
    { id: "land-signin", kind: "changed", selector: ".ld-nav-cta .lg-btn", title: "Sign in, top right", detail: "Says “Sign in” and opens the sign-in page." },
    { id: "land-video", kind: "changed", selector: ".ld-vid", title: "Launch video", detail: "A sharp picture of the queue with a play button in the middle. The player has captions you can switch on." },
    { id: "land-schools", kind: "changed", selector: ".ld-marquee", title: "School strip", detail: "Shorter fades at the sides and tighter spacing." },
    { id: "land-why", kind: "new", selector: "#why", title: "What goes wrong in a shared sheet", detail: "A new section right after the top: the problems, three answers, and how to bring your sheet." },
    { id: "land-sheet", kind: "changed", selector: ".ld-sheet-head", title: "Your spreadsheet, side by side", detail: "On a wide screen the problem sits beside the heading." },
    { id: "land-seasons", kind: "changed", selector: "#how", title: "A year in Coppice", detail: "Each season stays on screen longer and nothing jumps. Tablets and phones get a plain, still version." },
    { id: "land-seasons-tabs", kind: "changed", selector: ".ld-season-tabs", title: "Season tabs", detail: "A tab now lands on the finished picture instead of halfway through the drawing.", reach: "Wide screens only." },
    { id: "land-app-head", kind: "changed", selector: ".ld-screens-head", title: "The app, shorter intro", detail: "Less to read before the pictures." },
    { id: "land-try", kind: "changed", selector: ".ld-screens-try", title: "Open your own copy", detail: "Now a real button that starts the demo." },
    { id: "land-board-phone", kind: "changed", selector: ".ld-screen-board", title: "Board picture", detail: "On a phone it is shown larger and scrolls sideways in its frame." },
    { id: "land-drafts", kind: "new", selector: ".ld-screen-drafts", title: "A draft, then a fact check", detail: "New readable pictures of one draft and its fact check, with a new heading." },
    { id: "land-ask", kind: "new", selector: ".ld-screen-ask", title: "Ask Coppice picture", detail: "A new readable picture, with a note that it uses the optional AI." },
    { id: "land-capsule", kind: "changed", selector: ".ld-screen-capsule", title: "Time Capsule cards", detail: "Flat cards on a row of their own, in the same frame as the board picture." },
    { id: "land-features", kind: "changed", selector: ".ld-features", title: "Feature list", detail: "The menu's Features link opens the full list. An opened feature takes the full row. Research briefs and Prospect Scout are left out while they are switched off.", click: [".ld-more-toggle[aria-expanded=false]"], reach: "Folded until you open the full list." },
    { id: "land-agents", kind: "changed", selector: "#agents", title: "Your agents", detail: "New headline and text: optional, and off until you switch it on. The number of tools now comes from the live list." },
    { id: "land-trust", kind: "changed", selector: ".ld-trust-list", title: "Trust list", detail: "The line about AI is shorter." },
    { id: "land-start", kind: "changed", selector: ".ld-start-steps", title: "Setup steps", detail: "Say that you can paste cells as well as use a file." },
    { id: "land-faq", kind: "changed", selector: ".ld-faq", title: "Questions", detail: "“Is Coppice free?” now says why." },
    { id: "land-final", kind: "changed", selector: ".ld-final .ld-cta-row .lg-btn-primary", title: "Last call to sign in", detail: "Goes straight to Google too, with the same terms line." },
    { id: "land-foot", kind: "changed", selector: ".ld-foot-small", title: "Footer year", detail: "Always the current year." },
  ]),
  ...area("Sign in, legal and agent pages", {}, [
    { id: "signin-demo", kind: "new", route: "/signin", selector: ".lg-auth-try", title: "Back to the demo", detail: "Someone in the demo who opens the sign-in page can go straight back to it.", club: "demo", reach: "A full account is sent on to its club from here." },
    { id: "signin-deleted", kind: "behind the scenes", title: "Account deleted message", detail: "After you delete your account, the sign-in page confirms it. It shows only when you are signed out." },
    { id: "privacy-text", kind: "changed", route: "/privacy", selector: "main h1", title: "Privacy page", detail: "Covers export, deleting your account, the seven days to restore a club, and says “agents” throughout." },
    { id: "agent-text", kind: "changed", route: "/agent", selector: ".ag-h1", title: "Agent mode page", detail: "Says “agents” throughout and lists the 47 tools that really work here. Permanent delete is gone, and research tools are left out while that feature is off." },
    { id: "consent-short", kind: "changed", route: "/oauth/consent", selector: ".lg-consent-scopes", title: "Allow an agent: four short points", detail: "What the agent asks for in four lines, with Allow right after. A read-only request says it can't change anything.", club: "busy", reach: "Both buttons lead back to the list of changes." },
    { id: "consent-full", kind: "changed", route: "/oauth/consent", selector: ".lg-consent-full", title: "Allow an agent: the full list", detail: "Every permission in full, folded below the buttons.", club: "busy" },
    { id: "oauth-error", kind: "new", title: "Broken connection request", detail: "Gets its own page that says what to do. It used to open the queue or show raw code.", route: "/oauth/error", selector: "[data-oauth-error] .lg-auth-title, [data-oauth-error] .lg-auth-sub" },
    { id: "meta-titles", kind: "behind the scenes", title: "Page titles and link previews", detail: "A shorter main title, and Privacy, Terms and Agent mode have their own title when shared." },
  ]),
  ...area("Your clubs page", { route: WORKSPACES, open: "?list=1" }, [
    { id: "ws-restore", kind: "new", selector: '.lg-wssect[data-part="deleted"]', title: "Restore a deleted club", detail: "For seven days after deleting a club, any of its owners can bring it back.", club: "busy" },
    { id: "ws-gone", kind: "new", selector: ".lg-wsgone", title: "Old links to a deleted club", detail: "Open a notice with the last day to restore it, and owners get a Restore button.", club: "busy", open: "?deleted=[deletedId]" },
    { id: "ws-delete-account", kind: "new", selector: '.lg-wssect[data-part="account"]', title: "Delete my account", detail: "Here too, for people who belong to no club.", club: "busy" },
    { id: "ws-focus", kind: "changed", selector: ".lg-createform", title: "Welcome page", detail: "The club name is ready to type in when you arrive, and the time zone is guessed from your browser.", reach: "Open “New workspace”.", club: "busy" },
  ]),
  ...area("First run and tour", { route: HOME, club: "empty" }, [
    { id: "first-welcome", kind: "changed", selector: ".lg-tour-welcome", title: "Welcome card", detail: "Long club names fit, and there is one screen less to read before the tour.", reach: "Shows when the empty club opens." },
    { id: "first-page", kind: "changed", selector: ".lg-firstrun", title: "First page of a new club", detail: "Two steps in plain words. Importing and adding by hand both sit in step 1.", click: [".lg-tour-welcome .lg-tour-quiet"], walk: true },
    { id: "first-acts", kind: "changed", selector: ".lg-firstrun-acts", title: "First buttons", detail: "Import your list, or add one company by hand.", click: [".lg-tour-welcome .lg-tour-quiet"] },
    { id: "first-samples", kind: "changed", selector: ".lg-qsamples", title: "Sample companies", detail: "Three of the ten arrive as yours and due, so the queue has something to do.", club: "samples" },
    { id: "first-sample-tag", kind: "new", selector: ".lg-sampletag-co", title: "Sample tag", detail: "Every sample company carries the tag in the queue, board, search and on its page.", club: "samples" },
    { id: "first-sample-remove", kind: "changed", title: "Remove the samples", detail: "Asks first. Officers see a plain note, since only owners can remove them. Says where the samples go, and they are not offered again.", club: "samples", selector: ".lg-removesamples" },
    { id: "first-setup", kind: "changed", selector: ".lg-setup", title: "Finish setting up", detail: "Samples step out of the way before you invite people, an invite message is ready to copy, and the list stays until someone joins.", club: "samples" },
    { id: "first-setup-done", kind: "new", selector: ".lg-setup-done", title: "Setup is done", detail: "One line says so when your companies are in and a teammate has joined.", route: null, reach: "Shows for a few days after the last step is done." },
    { id: "tour-card", kind: "changed", selector: '.lg-tour-card:not([data-kind="done"])', title: "Tour cards", detail: "On another page the card shows at once with a button to go back, “Your turn” only shows when there is something to do, and Stop is always there.", click: [".lg-tour-pill", ".lg-tour-welcome .lg-btn:not(.lg-btn-primary, .lg-tour-quiet)"], reach: "Press Tour, then “Tour without samples”." },
    { id: "tour-last", kind: "changed", selector: '.lg-tour-card[data-kind="done"]', title: "Last tour card", detail: "With only samples in, it points an owner at importing their list and inviting officers.", reach: "Press Tour and go to the end." },
    { id: "tour-pill", kind: "changed", title: "Tour button", detail: "No longer cut off in the phone header.", selector: ".lg-tour-pill", click: [".lg-tour-welcome .lg-tour-quiet"] },
    { id: "demo-tidy", kind: "changed", selector: ".lg-demo-strip", title: "Demo club tidied", detail: "No Smart import card in its AI tour and no “Switch workspace” in its menus, since neither can work there.", club: "demo" },
  ]),
  ...area("Queue", { route: HOME, club: "busy" }, [
    { id: "queue-head", kind: "changed", selector: ".lg-pagehead", title: "Count beside Queue", detail: "Counts only what you can act on." },
    { id: "queue-others", kind: "new", selector: ".lg-qothers", title: "Other people's follow-ups", detail: "When nothing is due for you, one line says how many follow-ups others hold.", reach: "Shows when nothing is due for you.", route: null },
    { id: "queue-brief", kind: "changed", selector: ".lg-wbrief", title: "Monday brief", detail: "Loads after the list and holds its place, so nothing jumps. Its foot says whether AI wrote it." },
    { id: "queue-claim", kind: "changed", selector: ".lg-qact", title: "Claim and log", detail: "Claim turns into “Log outreach” at once, and goes back with the reason if someone else got there first." },
    { id: "queue-owner", kind: "changed", selector: "#needs-owner", title: "Needs an owner", detail: "Includes companies only written to by people who have left, with Claim on the row." },
    { id: "queue-fresh", kind: "changed", selector: "#fresh", title: "Fresh leads", detail: "If someone else took the company first, the row stays and says Taken, and the count is read again." },
    { id: "queue-quote", kind: "changed", title: "Notes in the queue", detail: "The closing quote mark is no longer cut off.", selector: ".lg-qnote, .lg-qnote-line" },
    { id: "queue-form", kind: "changed", selector: ".lg-qlogpanel", title: "Log form in the queue", detail: "One Cancel button; the second Close is gone.", click: [".lg-qlog[aria-expanded=false]"], reach: "Press “Log outreach” on one of your rows." },
    { id: "queue-later", kind: "changed", selector: ".lg-qlater-list", title: "Not due yet", detail: "In date order, with companies that have no date first." },
    { id: "queue-due", kind: "changed", selector: ".lg-qlater-due", title: "Dates with a year", detail: "A date says its year when it is not this year or is over half a year away. “Set a follow-up” opens the calendar." },
    { id: "queue-lost", kind: "changed", selector: ".lg-rownote", title: "Someone else got there first", detail: "On a phone the reason also shows as a red message at the foot of the screen, where you can see it.", reach: "Shows when two people claim the same company." },
  ]),
  ...area("Search, menus and messages", { route: BOARD, club: "busy" }, [
    { id: "nav-lit", kind: "changed", selector: ".lg-spine .lg-tab[data-lit], .lg-tabbar-item[aria-current]", title: "Lit tab", detail: "After the browser's Back, the lit tab is the page on screen. Adding a company lights the list you came from." },
    { id: "search", kind: "changed", selector: ".lg-pal-card", title: "Search", detail: "Finds every part of Settings, actions such as invite or export, pages by everyday words, and contacts by name, title or email.", click: [".lg-searchbar, [data-tour=search-tab]"], reach: "Press / or the search box, then try “export” or a contact's name.", walk: true },
    { id: "press-shade", kind: "changed", selector: ".lg-slipcard", title: "A pressed company is shaded", detail: "It stays shaded until its page opens, so you know the press counted.", reach: "Press a company to see it." },
    { id: "dialogs", kind: "changed", everywhere: true, selector: ".lg-dialog", title: "Question boxes", detail: "One question as the headline, the detail as plain text, and long names wrap.", reach: "Shows when something asks you to confirm, such as moving a company to Declined.", route: SETTINGS, club: "busy", click: ["[data-tour=mcp-switch] button, button[data-tour=mcp-switch]"], walk: true },
    { id: "toasts", kind: "changed", everywhere: true, selector: ".lg-note", title: "Short messages", detail: "Dark, so they stand out. You can click through them, and a phone shows one at a time.", reach: "Shows after you save something." },
  ]),
  ...area("Board", { route: BOARD, club: "busy" }, [
    { id: "board-claim", kind: "changed", selector: ".lg-slip-claim", title: "Claim on a card", detail: "Shows “You” at once, and goes back with the reason if someone else got there first." },
    { id: "board-due", kind: "changed", selector: ".lg-slip-due", title: "Dates on cards", detail: "Say the year when it helps, and follow the club's time zone." },
    { id: "board-more", kind: "changed", selector: ".lg-morelink", title: "Long columns", detail: "Start with 25 companies, then 50, 100, 150 and 200, so the board opens faster." },
    { id: "board-live", kind: "behind the scenes", title: "The board follows your teammates", detail: "While you are using it, a claim or a move by someone else shows within about 20 seconds. The queue does the same." },
  ]),
  ...area("Company page", { route: COMPANY, club: "busy" }, [
    { id: "co-follow", kind: "new", selector: ".lg-cofollow-btn", title: "Change the follow-up date", detail: "The date is a button that opens a calendar. Changing it logs no outreach." },
    { id: "co-nodate", kind: "new", selector: ".lg-cal-clear", title: "No follow-up date", detail: "The calendar can take the date off. The message then says what happened, and the history keeps the old date.", click: [".lg-cofollow-btn"], walk: true },
    { id: "co-undated", kind: "new", company: "undated", selector: '.lg-cofollow-btn[data-level="none"]', title: "Set a follow-up", detail: "A company with no date offers to set one." },
    { id: "co-name", kind: "changed", selector: ".lg-coname", title: "Company name", detail: "The tails of y and g are no longer cut off." },
    { id: "co-duplicate", kind: "new", company: "duplicate", selector: ".lg-coline .lg-duptag", title: "Possible duplicate", detail: "The page names the company it looks like." },
    { id: "co-ticket", kind: "changed", selector: ".lg-ticket", title: "Claim strip", detail: "Shows the time a claim ends on its last day, and the new holder at once when your outreach is refused." },
    { id: "co-stub", kind: "changed", selector: ".lg-ticket-stub", title: "End of the claim strip", detail: "Wide enough for the word Claimed at every size." },
    { id: "co-closed", kind: "new", company: "closed", selector: ".lg-closedcard", title: "Committed and Declined", detail: "Who closed it, when, and a Reopen button." },
    { id: "co-note", kind: "new", selector: ".lg-keptnote", title: "Your note is kept", detail: "A note you typed survives losing the claim, with Copy and Discard.", reach: "Shows when someone else takes the company while you are writing.", route: null },
    { id: "co-template", kind: "changed", selector: ".lg-tplpick", title: "Used a template", detail: "The list opens by itself on a first email and closes after logging. The picked template shows with the real names filled in and can be copied.", click: [".lg-tpldisc:not([open]) > summary"], reach: "Open “Used a template?” in the log form." },
    { id: "co-when", kind: "changed", selector: ".lg-followon", title: "Follow-up line in the log form", detail: "Says the date your choice lands on, with the year when it helps." },
    { id: "co-dates", kind: "changed", selector: ".lg-entrydate", title: "Outreach dates", detail: "A date with a year wraps on a phone instead of running into the name." },
    { id: "co-history", kind: "changed", selector: "#history", title: "History", detail: "Lists removed follow-up dates, with who removed them." },
    { id: "co-contacts", kind: "changed", selector: ".lg-co-contacts", title: "Contacts", detail: "The same email twice on one company is refused, an empty name has its own message, and long names wrap." },
    { id: "co-reply", kind: "changed", selector: ".lg-replyask-body", title: "Did they reply?", detail: "A clearer question with readable text.", reach: "Shows when you move a company to Replied with no reply marked." },
    { id: "add-errors", kind: "changed", route: "/[workspaceId]/companies/new", selector: ".lg-newform", title: "Add a company", detail: "Every wrong field is marked at once. A club can hold 10,000 companies." },
  ]),
  ...area("AI drafts", { route: COMPANY, club: "busy" }, [
    { id: "draft-head", kind: "changed", selector: "#draft-email .lg-draft-head", title: "What a draft costs", detail: "The demo says plainly that it shows two samples. With AI on it says a draft uses 2 credits and how many are left.", club: "demo" },
    { id: "draft-note", kind: "changed", selector: ".lg-draftnote", title: "Note for the draft", detail: "Says the text goes to an AI provider.", reach: "Needs an AI key, which this copy may not have." },
    { id: "draft-wait", kind: "new", selector: ".lg-aiwait", title: "Stop waiting", detail: "The waiting line changes as time passes, and you can stop waiting. A finished draft still turns up.", club: "demo", reach: "Shows for a moment after you press Draft." },
    { id: "draft-wait-phone", kind: "changed", selector: ".lg-quill-wait", title: "Waiting line on a phone", detail: "Wraps, so the page no longer slides sideways while a draft is written.", reach: "Shows for a moment while a draft is written." },
    { id: "draft-letter", kind: "changed", selector: ".lg-letter:not(.lg-letter-wait)", title: "How a draft reads", detail: "Greeting, short paragraphs and sign-off on their own lines, and the company is always named. Drafts show first; the fact check follows.", club: "demo", click: ["#draft-email button[type=submit]"], walk: true },
    { id: "draft-check", kind: "changed", selector: ".lg-cc-part", title: "Fact check", detail: "In the demo, edited text is never approved and the check says it is a sample.", club: "demo", click: ["#draft-email button[type=submit]"] },
    { id: "draft-sum", kind: "changed", selector: ".lg-cc-sum", title: "Fact check result", detail: "A check mark with “Nothing to look at”, or a line saying the AI check is still to come, running, or out of date after an edit.", club: "demo", click: ["#draft-email button[type=submit]"] },
    { id: "demo-sample", kind: "new", selector: ".lg-demoai", title: "Sample AI output", detail: "Every AI screen in the demo says its text is a sample.", club: "demo" },
    { id: "draft-refused", kind: "behind the scenes", title: "Drafts that break the rules are free", detail: "When every draft has to be thrown away, no credit and no daily draft is used, and the message says why." },
  ]),
  ...area("Import", { route: IMPORT, club: "samples", click: ["sheet"] }, [
    { id: "imp-header", kind: "new", selector: ".lg-imphead", title: "Finds your column names", detail: "Skips a title row, says which row it read and what it left out, and lets you pick another.", walk: true },
    { id: "imp-paste", kind: "changed", selector: ".lg-paste", title: "Paste your cells", detail: "Sits in the same box as the file. Cells with quotes, tabs and line breaks inside are read properly." },
    { id: "imp-columns", kind: "changed", selector: ".lg-colsrow", title: "Wide sheets work", detail: "Sheets with eight or more columns used to be refused. Empty columns at the end are ignored." },
    { id: "imp-status", kind: "changed", selector: ".lg-impstages", title: "Your status column", detail: "Statuses it can't read come first and each needs a choice. Short forms such as “mtg scheduled” get a suggestion with the reason." },
    { id: "imp-dnc", kind: "new", selector: ".lg-impdnc", title: "Do not contact", detail: "Rows marked that way come in as Declined with the words kept in the notes, unless you ask for something else." },
    { id: "imp-follow", kind: "changed", selector: ".lg-impfollow", title: "When they come back", detail: "Asks when companies you already emailed should return to the queue.", reach: "Shows once you choose Contacted for one of the statuses." },
    { id: "imp-unread", kind: "new", selector: ".lg-impstage[data-unread]", title: "Statuses such as ??", detail: "A status with no letters or numbers is listed and needs a stage. It used to come in as if it were blank.", reach: "Needs a sheet with such a status." },
    { id: "imp-odd", kind: "new", selector: ".lg-malformed", title: "Rows that are not companies", detail: "Totals, repeated headings and your own club's name are listed and skipped unless you choose them." },
    { id: "imp-dups", kind: "changed", selector: ".lg-dupsays", title: "Duplicates", detail: "Each card shows what the sheet says and what you lose by skipping the row. A do-not-contact line moves to the row you keep." },
    { id: "imp-checks", kind: "new", selector: ".lg-importchecks", title: "What holds the Import button", detail: "Lists what is left to decide, with a link to each." },
    { id: "imp-confirm", kind: "changed", selector: ".lg-impconfirm", title: "The tick before importing", detail: "Counts only the rows that will really come in, and counts again when you change a choice." },
    { id: "imp-nothing", kind: "changed", selector: ".lg-impnothing", title: "A sheet you already imported", detail: "Says at the top that every company is already in Coppice, with a link to the duplicates.", reach: "Import the same sheet twice." },
    { id: "imp-early", kind: "behind the scenes", route: null, title: "A file chosen too early", detail: "A file picked before the page had finished loading is now read. It used to be ignored." },
    { id: "imp-result", kind: "changed", selector: ".lg-importdone-what", title: "Import finished", detail: "One plain line for each outcome: coming back and when, fresh leads, committed or declined.", reach: "Shows after you finish the import." },
    { id: "imp-lists", kind: "changed", selector: ".lg-resultlists", title: "Worth a look", detail: "Bad emails and websites are kept in the notes and listed. They no longer stop the row.", reach: "Shows after you finish the import." },
    { id: "imp-smart", kind: "changed", selector: ".lg-smart-cost", title: "Smart import, before you tick", detail: "Says what goes to the AI and what it uses. Committed rows now come in as In conversation.", reach: "Needs an AI key, which this copy may not have.", club: "samples" },
    { id: "imp-limits", kind: "behind the scenes", route: null, title: "Safe import files", detail: "A hostile file can't freeze the server, a broken quote names the company it is on, and the rows-to-fix file can't run formulas." },
  ]),
  ...area("Ask Coppice", { route: ASK, club: "demo" }, [
    { id: "ask-wait", kind: "new", selector: ".lg-askturn .lg-aiwait", title: "Stop waiting", detail: "The waiting text changes, and you can stop waiting.", reach: "Shows while an answer is on its way." },
    { id: "ask-reply", kind: "changed", selector: ".lg-askreply", title: "Answers", detail: "A plan opens with one line. In the demo, a question it can't take says the demo answers a fixed set.", reach: "Ask something, or press a suggestion.", click: [".lg-askstarter"], walk: true },
    { id: "ask-sorted", kind: "changed", selector: ".lg-askans", title: "Lists in answers", detail: "“Sorted by most overdue” no longer shows on lists with no dates.", reach: "Ask something, or press a suggestion.", click: [".lg-askstarter"] },
    { id: "ask-open", kind: "changed", selector: ".lg-askopen", title: "Companies someone else holds", detail: "Show Open instead of Claim.", reach: "Press a suggestion whose answer lists companies." },
    { id: "ask-change", kind: "changed", selector: ".lg-askform", title: "Asking for a change", detail: "“Delete Acme” gets a plain answer that Ask can't change anything, with a link to the company. “Follow up this week” lists what is due.", reach: "Type a request such as “delete a company”." },
    { id: "ask-stages", kind: "new", selector: ".lg-askstats", title: "How many at each stage", detail: "Ask how many companies are at each stage and get the same counts as Stats, with a link there.", reach: "Ask “How many companies are at each stage?”" },
    { id: "ask-off", kind: "changed", selector: ".lg-blank-shot", title: "Ask with AI off", detail: "The empty page shows the new, readable picture.", club: "samples" },
  ]),
  ...area("Stats", { route: STATS, club: "busy" }, [
    { id: "stats-verdict", kind: "changed", selector: ".lg-verdict", title: "Best and worst", detail: "Says why there is no clear best or worst, and chances are worded plainly." },
    { id: "stats-rating", kind: "changed", selector: ".lg-c-standing", title: "Rating column", detail: "“Rated” became “Enough sends”.", reach: "Wide screens only." },
    { id: "stats-words", kind: "changed", selector: ".lg-explain", title: "In plain words", detail: "Says when AI wrote it and who asked, and you can stop waiting.", reach: "Needs an AI key, which this copy may not have." },
    { id: "stats-missing", kind: "changed", selector: ".lg-stats-more:has(.lg-gaps)", title: "Missing data", detail: "No longer counts the same sends twice." },
  ]),
  ...area("Time Capsule", { route: CAPSULE, club: "busy" }, [
    { id: "cap-leaving", kind: "changed", selector: '.lg-cap-step[data-step="leaving"]', title: "Who is leaving", detail: "Counts and releases only claims that are still running.", click: TO_STEP(1) },
    { id: "cap-steps", kind: "changed", selector: ".lg-cap-steps", title: "Steps tick themselves", detail: "Who is leaving and Playbook tick once you have seen them. The step is in the address, so reload, Back and links work." },
    { id: "cap-progress", kind: "changed", selector: ".lg-cap-progress", title: "Reading progress", detail: "Counted in companies, with a Pause button, and the intro matches your AI setting.", club: "demo", click: [...TO_STEP(2), ".lg-cap-step[data-step=cards] .lg-btn-primary"], reach: "Shows while the cards are being read." },
    { id: "cap-review", kind: "changed", selector: '.lg-cap-step[data-step="review"] .lg-cap-actionrow', title: "Approve all asks first", detail: "It is the quieter button until one card is decided, and says approval can't be undone.", click: TO_STEP(3), walk: true },
    { id: "cap-quote", kind: "changed", selector: ".lg-cap-quote", title: "Quotes on cards", detail: "A point that equals its quote is shown once.", club: "demo", click: [...TO_STEP(2), ".lg-cap-step[data-step=cards] .lg-btn-primary"], reach: "Then press “Read the notes with AI”." },
    { id: "cap-calendar", kind: "changed", selector: ".lg-cap-calrow", title: "Re-contact calendar", detail: "Proposals come first. One later than the date already set is left out, with “Use it”.", click: TO_STEP(5) },
    { id: "cap-nodates", kind: "new", selector: ".lg-cap-caltools .lg-cap-nodates", title: "No dates this year", detail: "Finishes the calendar step without dates, with Undo.", click: TO_STEP(5), walk: true },
    { id: "cap-publish", kind: "changed", selector: ".lg-cap-summary", title: "Publish", detail: "Counts only the dates that are really on companies, and says so when none are set.", click: TO_STEP(6), walk: true },
    { id: "cap-counts", kind: "changed", selector: ".lg-page-capsule .lg-cap-hero", title: "Time Capsule numbers", detail: "A reply marked by mistake and undone within seven days is not counted, and the shares by channel add up to 100." },
    { id: "cap-archive", kind: "changed", selector: '[data-tour="capsule-ask"]', title: "Ask the Archive", detail: "You can stop waiting, notes are ranked by the rarest word you asked about, and a company that answered earlier is no longer called “no reply yet”.", reach: "Needs a published capsule and AI on." },
  ]),
  ...area("Fact sheet", { route: "/[workspaceId]/facts" }, [
    { id: "facts-off", kind: "changed", selector: ".lg-packetoff, .lg-page-facts .lg-hint", title: "Fact sheet", detail: "With AI off it says drafting is off. In the demo it explains why there is no upload.", club: "demo" },
    { id: "facts-private", kind: "changed", selector: ".lg-addfact, .lg-factadd", title: "No contact details in facts", detail: "A fact with an email address or phone number is refused, and an older one can't be used in drafts.", club: "busy" },
    { id: "facts-agent", kind: "new", selector: ".lg-factgroup", title: "Facts from agents", detail: "Sit in their own group that says whose agent added them.", club: "busy" },
  ]),
  ...area("Settings", { route: SETTINGS, club: "busy" }, [
    { id: "set-members", kind: "changed", selector: "#members .lg-mrow", title: "Members", detail: "Making an owner an officer asks first. The longest-standing owner can't be removed by the others, and the menu says why." },
    { id: "set-invite", kind: "changed", selector: ".lg-inviteform", title: "Invite an officer", detail: "A quick second press on Create invite no longer shows an error under the invite you just made." },
    { id: "set-samples", kind: "new", selector: ".lg-set-samples", title: "Clear the samples before inviting", detail: "A line offers to remove the sample companies before your officers arrive.", club: "samples" },
    { id: "set-agents", kind: "changed", selector: "#agents .lg-agents-head, #agents .lg-agents-lead", title: "Agents", detail: "One sentence says it is off, and the slogan is gone." },
    { id: "set-agents-guide", kind: "changed", selector: ".lg-agents-guide", title: "How to connect an agent", detail: "The long guide is folded while agents are off, so Settings is less than half as long on a phone." },
    { id: "set-agents-steps", kind: "changed", selector: ".lg-agents-client", title: "Connect your agent, step by step", detail: "New steps for Claude, ChatGPT, Gemini, GitHub Copilot, Cursor and Claude Code, with plan notes and settings to copy." },
    { id: "set-agents-ask", kind: "changed", selector: "[data-tour=mcp-switch]", title: "Turning agents on", detail: "Asks first." },
    { id: "set-agents-example", kind: "changed", selector: ".lg-agents-example-cap", title: "Example chat", detail: "Labelled as an example with made-up companies." },
    { id: "set-agents-access", kind: "changed", selector: ".lg-agents-access", title: "What agents can't do", detail: "Agents can't delete contacts, facts or packets any more." },
    { id: "set-ai", kind: "changed", selector: "#ai", title: "AI features", detail: "Turning AI on asks first, and used-up credits are worded plainly." },
    { id: "set-templates", kind: "changed", selector: "#templates", title: "Templates", detail: "The section stays open after you add one." },
    { id: "set-stepper", kind: "changed", selector: ".lg-stepper", title: "Number pickers", detail: "A refusal shows under the number instead of inside it." },
    { id: "set-zone", kind: "new", selector: "#time-zone", title: "Time zone", detail: "Owners choose the club's time zone from a list grouped by region. It says so when today's date changes." },
    { id: "set-export", kind: "new", selector: "#export", title: "Export your data", detail: "Download companies, contacts and outreach as CSV files." },
    { id: "set-danger", kind: "changed", selector: "#workspace", title: "Delete the workspace", detail: "Says it can be restored for seven days. Capitals and spaces don't matter when you type the name." },
    { id: "set-account", kind: "new", selector: "#account", title: "Delete your account", detail: "Refuses if you are a club's only owner, and names the club." },
  ]),
  ...area("Speed", {}, [
    { id: "speed-tabs", kind: "behind the scenes", title: "Tabs open at once", detail: "A page you have visited opens instantly, and pointing at a link loads its page ahead." },
    { id: "speed-fresh", kind: "behind the scenes", title: "Pages keep themselves fresh", detail: "Every list page, Stats, Time Capsule and Settings refresh when you come back to the tab and while you use them, and wait while you are typing." },
    { id: "speed-reads", kind: "behind the scenes", title: "Fewer database reads", detail: "Who you are, your club and the board year are read once per page." },
    { id: "speed-files", kind: "behind the scenes", title: "Pictures and video are kept", detail: "The landing page's pictures are kept for a year, video and icons for an hour." },
    { id: "speed-ai", kind: "behind the scenes", title: "AI time limits", detail: "Each AI call has one time limit, and the fact check no longer blocks claiming or logging." },
    { id: "speed-demo", kind: "behind the scenes", title: "The demo opens faster", detail: "Claims are made in one go and clean-up runs after the visitor has their answer." },
    { id: "speed-icons", kind: "behind the scenes", title: "No flash of broken icons", detail: "Icons are drawn in one piece, so the browser's security rules no longer trip on them." },
    { id: "speed-pages", kind: "behind the scenes", title: "Every page loads faster", detail: "On a busy club the queue takes about a third of the server time it did, and a company page about half." },
    { id: "speed-trips", kind: "behind the scenes", title: "Fewer waits on the database", detail: "Lists and counts are asked for together, and each request needs one round trip fewer." },
    { id: "speed-js", kind: "behind the scenes", title: "Less code to download", detail: "Company and import pages send about 12% less JavaScript." },
  ]),
  ...area("Security and data", {}, [
    { id: "sec-rls", kind: "behind the scenes", title: "Database locks on sign-in tables", detail: "18 tables for sign-in, membership and counters now have row-level security." },
    { id: "sec-tokens", kind: "behind the scenes", title: "Google tokens encrypted", detail: "They are stored encrypted." },
    { id: "sec-limits", kind: "behind the scenes", title: "Limits on saving", detail: "A write limit for each person and 10,000 companies for each club, each with a clear message." },
    { id: "sec-pdf", kind: "behind the scenes", title: "PDFs read apart", detail: "An uploaded packet is read in its own worker with time and memory limits." },
    { id: "sec-ai-share", kind: "behind the scenes", title: "AI shared fairly", detail: "Past half of the day's AI calls, a club that used a tenth of them waits." },
    { id: "sec-agents", kind: "behind the scenes", title: "Agents held back", detail: "An agent stuck in a loop is told to wait, and agents have no permanent delete. Their import tools return rows to check." },
    { id: "sec-agent-tools", kind: "behind the scenes", title: "Tools that match what is on", detail: "Agents only see tools for features that are switched on, and refusals come back as plain text." },
    { id: "sec-agent-import", kind: "behind the scenes", title: "Agents import with the same checks", detail: "Statuses nobody could read and do-not-contact rows go back to the person before anything is saved." },
    { id: "sec-claims", kind: "behind the scenes", title: "Claims never get shorter", detail: "Logging or renewing can only keep or extend a claim." },
    { id: "sec-signout", kind: "behind the scenes", title: "Signing out clears the tab", detail: "Kept notes and pages are removed from the browser." },
    { id: "sec-removed", kind: "behind the scenes", title: "Removed from a club", detail: "Someone removed while a page is open is told so and gets their note back." },
    { id: "sec-role", kind: "behind the scenes", title: "Changed roles", detail: "An owner who becomes an officer is told, and every refusal says “Only owners can do that.”" },
    { id: "sec-cron", kind: "behind the scenes", title: "Daily clean-up", detail: "Also removes old demo clubs, expired sign-ins, unused agents and clubs deleted over seven days ago." },
    { id: "sec-404", kind: "behind the scenes", title: "Real “not found” answers", detail: "Made-up addresses answer 404, and /skills goes to its list." },
    { id: "sec-export", kind: "behind the scenes", title: "Exports are safe to open", detail: "A cell that looks like a formula is made harmless, also when it holds several lines. Rows are sorted." },
    { id: "sec-forms", kind: "behind the scenes", title: "Forms mark every wrong box", detail: "All wrong boxes are marked at once, and an old error clears when you send again." },
    { id: "sec-signin-size", kind: "behind the scenes", title: "Sign-in can't be flooded", detail: "Requests to sign-in have a size limit, agent sign-ups have a daily limit, and sign-in addresses Coppice doesn't use are off." },
    { id: "sec-day", kind: "behind the scenes", title: "A daily limit on saves", detail: "One person can save 3,000 times a day, so one account can't fill the database." },
    { id: "sec-slow-files", kind: "behind the scenes", title: "Crafted files can't tie up the server", detail: "A 300 KB file built to be slow went from over two seconds to a twentieth of one." },
    { id: "sec-ai-back", kind: "behind the scenes", title: "Refused drafts give their AI call back", detail: "Before, one account could use up every club's AI for the day without a single draft being written." },
    { id: "sec-restart", kind: "behind the scenes", title: "No fresh AI limits by starting over", detail: "After three deleted clubs in a week, the next new one waits. Restoring one always works." },
    { id: "sec-agent-text", kind: "behind the scenes", title: "Spreadsheet text stays marked", detail: "When a refusal quotes a cell from a sheet, agents get that text marked as untrusted." },
    { id: "sec-packages", kind: "behind the scenes", title: "Package updates", detail: "Five small packages with known security problems were updated." },
  ]),
];
