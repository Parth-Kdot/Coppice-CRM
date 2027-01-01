// The two onboarding tours as data: which cards there are, what each says, and which real control
// it points at. Pure (no database, no DOM), so the card lists are tested directly
// (tests/onboarding-steps.test.ts); components/ledger/tour.tsx draws them.
//
//   basicsSteps(ctx)  The basics, taken once on the first visit (someone who finished them in another
//                     workspace skips them; everyone else, existing members included, takes them once):
//                     welcome, queue, claim, log with a follow-up, board, add or import, search,
//                     (owners) invite, connect your agents, done. Officers get 9 cards, owners 10; a
//                     demo copy leaves out the invite card, since invites are off there. The done card
//                     goes back to the queue and closes on the design philosophy (PRINCIPLES) and a few
//                     concrete things to try next. An officer who finished them and is now an owner
//                     gets only the invite card.
//   aiSteps(ctx)      The optional AI tour, offered after the basics when AI works here (otherwise
//                     in Settings once an owner switches AI on, and always in the account menu), grouped by page so it moves as
//                     little as it can: fact sheet, Smart import, Pitch Drafter, Claim Checker, Who to
//                     contact (one company page), Ask Coppice, Explain these numbers (template stats), agent access,
//                     AI usage (Settings), done. With AI
//                     unavailable or off, the AI-only cards collapse into one card that says so. With
//                     no company yet, the company-page cards show a drawing instead of a page.
//
// Each card is one short title and one sentence. `anchors` name the real control it points at, in
// order of preference: the first one that is on the page and visible gets the highlight. An anchor
// is a data-tour value, or a plain CSS selector (it starts with "#", "." or "[") for a control
// that has no data-tour hook. A card whose control is missing shows centred, with `illustration` if
// it has one.

export type TourName = "basics" | "ai";
export type TourRole = "owner" | "member";

// Where a card's control lives. "company" is a company page the tour picks (yours first).
export type TourRoute = "queue" | "board" | "company" | "import" | "facts" | "ask" | "stats" | "capsule" | "settings";

export type Illustration = "queue" | "claim" | "log" | "board" | "check" | "draft" | "brief" | "smart";

// What "Show me" acts out on the real page (components/ledger/tour-demo.ts), with a pointer that
// glides from the card to each control. It does the real thing wherever that leaves nothing behind;
// anything it types is cleared again and anything it opens is closed. In a demo copy (`live`), the
// AI cards press the real AI buttons too (the demo's AI is scripted, free and instant), so the
// visitor sees a real result; in a real workspace they stop short of spending credits or claiming,
// and the pointer rests on the button with a short caption (`say`).
//   point   rests on the button the card is about, with its caption.
//   walk    (the queue) moves down the first rows, saying how due each one is, and ends on Log
//           outreach.
//   preview rests on the button while the card plays a drawing of what it gives you (`preview`).
//           Only for what can't be run on the page (the research brief).
//   smart   loads the sample sheet into the real importer (nothing is saved until Import), shows a
//           notes cell from it, then opens Smart import's own switch where it is offered.
//   claim   live, presses Claim on the first fresh lead (the card then says whose it is and until
//           when); otherwise rests on it with its caption.
//   log     picks another follow-up date and types a note, then puts both back.
//   board   opens a card's stage menu and points at another stage, then shows the card moving to
//           that column (a copy of it, so nothing is saved), and closes the menu.
//   add     opens the Add menu, then Add a company, types the name of a company already here and
//           presses Save (live): the duplicate check stops it before anything is saved. Then back.
//   search  opens search and types the start of a real company name (or a page), so a result
//           shows, then closes it.
//   invite  types an example address into the invite field, then clears it.
//   ask     types a question into Ask Coppice; live, it asks it and points at the answer.
//   agents  points at the example chat ("Then just ask"), then opens "How it works under the hood"
//           for a moment, and folds it away again.
//   facts   points at a verified fact, then at the packet upload.
//   draft   live: presses Draft two emails and points at the drafts when they arrive.
//   check   points at a flagged line in a draft's fact check (live, it drafts first if there is no
//           draft yet); otherwise in the card's own drawing of one.
//   explain live: presses Explain these numbers and points at the explanation.
//   recap   opens "Your year in Coppice" and turns a few of its pages, then closes it.
//   mcp     walks the list of what agents changed (when it is open), then rests on the owner's switch.
export type TourDemo = "point" | "walk" | "preview" | "claim" | "log" | "board" | "add" | "search" | "invite" | "ask" | "agents" | "facts" | "draft" | "check" | "explain" | "recap" | "mcp" | "smart";

// A done card's ways on: concrete things to try next (tour.tsx turns each into a link).
//   fresh   the queue's Fresh leads, opened, with the first Claim button focused
//   draft   the tour's company page, at Draft an email
//   ask     Ask Coppice
//   new     Add a company
//   import  Import, and invite: Settings, at the invite form (an owner whose companies are all samples)
//   signin  sign in to make your own workspace (demo copies)
export type TryNext = { label: string; to: "fresh" | "draft" | "ask" | "new" | "import" | "invite" | "signin" };

export type TourStep = {
  key: string;
  kind: "welcome" | "coach" | "done";
  title: string;
  body: string;
  // null: the control is on every page (the search), or there is no control (done cards).
  route: TourRoute | null;
  anchors: string[];
  // Phone (760px and narrower) prefers these, then falls back to `anchors`.
  phoneAnchors?: string[];
  // What the card says on a phone instead of `body` (there is no keyboard shortcut there).
  phoneBody?: string;
  // What the card says instead of `body` when the control found is this anchor (the claim banner
  // stands in for the log form until the company is claimed).
  anchorBody?: { anchor: string; body: string };
  illustration?: Illustration;
  // Show the illustration too when the control found is not this anchor (the Fact check card,
  // pointing at Draft until there is a draft to check).
  drawUnless?: string;
  // What "Show me" acts out (above). Without one it rests on the highlighted control ("point").
  demo?: TourDemo;
  // The short caption beside the pointer while it rests on the control ("point", "preview").
  say?: string;
  // What the card plays on Show me for a "preview" demo (components/ledger/tour-art.tsx).
  preview?: Illustration;
  // What else on the page the card must not sit on (anchors written the same way): the numbers the
  // card talks about, buttons next to its control. The card keeps to its corner unless it would
  // cover one of these, or the control itself.
  keep?: string[];
  // Where the pointer goes inside (or near) the highlighted control, in order of preference: the
  // one button the card is about. Anchors written the same way.
  spot?: string[];
  // A short faint line under the body: what to try yourself after "Show me".
  tip?: string;
  // What the tip says on a phone instead (there is no Enter key to press there).
  phoneTip?: string;
  // The tip only says what a demo copy leaves out, so it is never introduced as the person's turn.
  tipIsNote?: boolean;
  // Desktop: the card sits right under this box, at its width, when the window has room there
  // (Connect your agents: under the example chat, in the section's right column).
  dockBelow?: string;
  // Desktop: scroll the control to the top of the window rather than centring it, so the card's
  // corner sits on the less important end of the page (the log form: the contacts stay in view).
  alignTop?: boolean;
  // The data-tour of a collapsed disclosure to open when the card shows (the company page's AI tools).
  open?: string;
  // A link inside the card, for a card that sends you somewhere else (AI off: Settings).
  link?: { route: TourRoute; label: string };
  // A done card's short closing list: the ideas Coppice is built on (PRINCIPLES).
  principles?: { title: string; lines: readonly string[] };
  // A done card's concrete next things to try.
  tryNext?: TryNext[];
};

// The design philosophy, as the basics' done card states it: the one idea the features come from.
export const PRINCIPLES = {
  title: "Built for agents. Answerable to people.",
  lines: ["Every door a person has, an agent has too.", "The model writes the words. Code writes the facts.", "AI proposes. A person commits."],
} as const;

// Connect your agents: for everyone, the last card before the done card. It shows what an agent
// does here rather than the connect steps: the ring goes round the example chat ("Then just ask"),
// and Show me opens "How it works under the hood". A try-it copy shows the block too, with
// connecting switched off, so its tip says where connecting works.
const agentsStep = (demo: boolean, role: TourRole): TourStep => ({
  key: "agents",
  kind: "coach",
  title: "Connect your agents",
  body: "Ask Claude, ChatGPT or Cursor about your sponsors. It works with your permissions, and its changes show its name.",
  route: "settings",
  anchors: [".lg-agents-example", "connect-agents"],
  // The example's question and answer; the card keeps off them and off the section's heading.
  spot: [".lg-agents-ask", ".lg-agents-reply"],
  keep: [".lg-agents-head", ".lg-agents-lead", ".lg-agents-example"],
  // The example goes to the top of the window and the card sits under it, in the right column, so
  // neither the setup steps nor the lead are covered.
  alignTop: true,
  dockBelow: ".lg-agents-example",
  demo: "agents",
  ...(demo ? { tipIsNote: true } : {}),
  // Agents start switched off: an owner is told where the switch is, an officer who turns it on.
  tip: demo
    ? "Connecting is off in the demo. In your own workspace, add the address to your agent as a custom connector."
    : role === "owner"
      ? "Switch on Allow agents at the top of this section, then add the address to your agent as a custom connector."
      : "Add the address to your agent as a custom connector. If agents are off here, an owner switches them on.",
});

export type BasicsContext = {
  role: TourRole;
  // The workspace has no companies yet: the first-run panel stands in for the queue.
  empty: boolean;
  // The role the basics were finished as, or null if they were never finished.
  basicsRole: TourRole | null;
  claimWindowDays?: number;
  // How many cards the AI tour has, for the done card's estimate.
  aiCards?: number;
  // The server has an AI key, and an owner switched AI on for this workspace. Only then does the
  // done card offer the AI tour: with AI unavailable or off, most of it would be about features
  // that can't be used yet, so it is offered later instead (Settings, once AI is switched on).
  aiConfigured?: boolean;
  aiOn?: boolean;
  // A try-it copy: tips say what only works in your own workspace.
  demo?: boolean;
  // Every company here came from the sample sheet: an owner's next step is their own list.
  samplesOnly?: boolean;
};

export type AiContext = {
  role: TourRole;
  // The server has an AI key (lib/ai/client.ts isConfigured).
  aiConfigured: boolean;
  // An owner switched AI on for this workspace.
  aiOn: boolean;
  // An owner allowed outside agents (MCP) for this workspace.
  mcpOn: boolean;
  // The workspace has no companies yet, so there is no company page to show.
  empty?: boolean;
  // The Who to contact brief is shown (lib/features.ts SHOW_RESEARCH_BRIEF). Off: no card for it.
  researchOn?: boolean;
  // A try-it copy: agents can't be switched on there, so the card says where they can.
  demo?: boolean;
};

export const ROUTE_LABELS: Record<TourRoute, string> = {
  queue: "Go to the queue",
  board: "Go to the board",
  company: "Open a company",
  import: "Go to Import",
  facts: "Go to Facts",
  ask: "Go to Ask Coppice",
  stats: "Go to Stats",
  capsule: "Go to the Time Capsule",
  settings: "Go to Settings",
};

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const inviteStep: TourStep = {
  key: "invite",
  kind: "coach",
  title: "Invite your officers",
  body: "Invite your officers by their Google email, then send them the copied invite message.",
  route: "settings",
  anchors: ["invite", "settings-members", '[aria-labelledby="set-invites"]', '[aria-labelledby="set-members"]'],
  demo: "invite",
  tip: "Officers claim companies and log outreach. Owners can also change Settings and hand the year on to the next board.",
};

export function basicsSteps({ role, empty, basicsRole, claimWindowDays = 14, aiCards, aiConfigured = true, aiOn = true, demo = false, samplesOnly = false }: BasicsContext): TourStep[] {
  // Finished as an officer, an owner now: the one card they have not seen.
  if (basicsRole === "member" && role === "owner") return [inviteStep];

  const steps: TourStep[] = [
    {
      key: "welcome",
      kind: "welcome",
      title: "Welcome",
      body: "Two minutes on how the team works here.",
      route: "queue",
      anchors: [],
    },
    {
      key: "queue",
      kind: "coach",
      title: "Your queue",
      body: empty
        ? "Once companies are in, this is your to-do list: companies whose follow-up date has arrived, oldest first."
        : "This is your to-do list: companies whose follow-up date has arrived, oldest first.",
      route: "queue",
      anchors: empty ? ["firstrun"] : ["queue-list"],
      illustration: "queue",
      ...(empty
        ? {}
        : {
            demo: "walk" as const,
            spot: [".lg-qlog"],
            keep: [".lg-qrow .lg-qgrid"],
            tip: "Overdue follow-ups sit at the top. After you email one, press Log outreach on its row.",
          }),
    },
    {
      key: "claim",
      kind: "coach",
      title: "Claim before you email",
      // An empty workspace has no Claim button yet: the card says where it will be.
      body: empty
        ? `Each company you add gets a Claim button. Claim before you email so nobody double-pitches. A claim lasts ${days(claimWindowDays)}.`
        : `Fresh leads are companies nobody holds yet. Claim one before you email so nobody double-pitches. A claim lasts ${days(claimWindowDays)}.`,
      route: "queue",
      // Fresh leads, opened for you, with its Claim buttons; with no fresh leads, any Claim button.
      anchors: empty ? [] : ["#fresh", "queue-claim"],
      // A phone: the section is taller than the window, so the ring goes round the first lead.
      phoneAnchors: empty ? undefined : ["#fresh .lg-qlist > li:first-child"],
      open: empty ? undefined : "#fresh",
      illustration: "claim",
      ...(empty
        ? {}
        : {
            demo: "claim" as const,
            spot: ['#fresh [data-tour="queue-claim"]', "queue-claim"],
            say: "Press Claim to take it",
            tip: "Press Claim on any fresh lead. It moves up to Yours, and your teammates see it's taken.",
          }),
    },
    {
      key: "log",
      kind: "coach",
      title: "Log it, pick a follow-up",
      body: empty
        ? "Each company page will have a Log outreach form. After you email, log it there and pick a follow-up date."
        : "After you email, log it here and pick a follow-up date. The company comes back to your queue that day.",
      // An empty workspace has no company page to show yet: the drawing stands in.
      route: empty ? null : "company",
      anchors: empty ? [] : ["log-outreach", "log-followup", "company-claim"],
      anchorBody: { anchor: "company-claim", body: "Claim it, then log your email here and pick a follow-up date. It comes back to your queue that day." },
      alignTop: true,
      illustration: "log",
      ...(empty
        ? {}
        : {
            demo: "log" as const,
            tip: "Pick when to check back, add a short note, then press Log outreach. The stage moves to Contacted for you.",
          }),
    },
    {
      key: "board",
      kind: "coach",
      title: "The board",
      body: empty
        ? "Once companies are in, the board shows every one by stage. When a reply comes in, you move it along."
        : "Every company by stage. When a reply comes in, move it: drag it, or tap its stage mark.",
      // An empty board shows nothing yet: the drawing stands in, without leaving the page.
      route: empty ? null : "board",
      anchors: empty ? [] : ["slip-move", "board-columns"],
      illustration: "board",
      ...(empty
        ? {}
        : {
            demo: "board" as const,
            tip: "Drag a card to another column, or press its stage mark and pick where it goes.",
          }),
    },
    {
      key: "add",
      kind: "coach",
      title: "Add companies",
      body: "Bring in your sponsor spreadsheet or add one company. Possible duplicates are caught for you.",
      route: "queue",
      // An owner's first-run checklist: the card points at its steps as a whole and sits under them,
      // so it never covers "Add a company" while it describes it.
      // Ending on the panel itself, so the card still has its place if the panel's inner hooks change.
      anchors: empty ? (role === "owner" ? ["firstrun-steps", "firstrun-import", "firstrun"] : ["firstrun-add", "firstrun"]) : ["add-menu"],
      phoneAnchors: empty ? undefined : ["tab-add"],
      demo: empty ? "point" : "add",
      ...(empty ? { spot: ["firstrun-import", "firstrun-add"], say: "Start here: your spreadsheet as it is" } : {}),
      tip: "Import takes a CSV straight from Google Sheets or Excel, and duplicates wait for you to decide.",
    },
    {
      key: "search",
      kind: "coach",
      title: "Find anything",
      body: "Ctrl K or / finds any company from anywhere.",
      phoneBody: "Tap Search to find any company from anywhere.",
      route: null,
      anchors: ["search"],
      phoneAnchors: ["search-tab"],
      demo: "search",
      phoneTip: "Type the start of a company name and tap it in the list.",
      // Ask Coppice is only a page to jump to while AI works here.
      tip:
        aiConfigured && aiOn
          ? 'Type the start of a company name and press Enter. Search for "Ask Coppice" to jump to the chatbot.'
          : "Type the start of a company name and press Enter, or a page like Stats or Settings.",
    },
  ];
  // Invites are off in a demo copy: no card that only says so.
  if (role === "owner" && !demo) steps.push(inviteStep);
  steps.push(agentsStep(demo, role));
  const aiWorks = aiConfigured && aiOn;
  steps.push({
    key: "done",
    kind: "done",
    title: "You're ready.",
    body:
      role === "owner" && empty
        ? "Next: bring in your sponsor list. Replay this tour any time from the account menu."
        : aiWorks
        ? aiCards
          ? `Recommended next: the AI tour, ${aiCards} short cards.`
          : "Recommended next: the AI tour."
        : aiConfigured && role === "owner"
          ? "When you switch AI on in Settings, you'll be offered a short tour of what it does."
          : "Replay this tour any time from the account menu.",
    // Back on the queue, where the work is, with something concrete to try.
    route: "queue",
    anchors: [],
    principles: PRINCIPLES,
    tryNext: empty
      ? [{ label: "Add one company by hand", to: "new" as const }, ...(demo ? [{ label: "Make your own workspace", to: "signin" as const }] : [])]
      : [
          ...(samplesOnly && role === "owner" && !demo ? [{ label: "Import your sponsor list", to: "import" as const }, { label: "Invite your officers", to: "invite" as const }] : []),
          { label: "Claim a fresh lead", to: "fresh" as const },
          ...(aiWorks ? [{ label: "Draft an email with AI", to: "draft" as const }, { label: "Ask who's overdue", to: "ask" as const }] : []),
          ...(demo ? [{ label: "Make your own workspace", to: "signin" as const }] : []),
        ],
  });
  return steps;
}

export function aiSteps({ role, aiConfigured, aiOn, mcpOn, empty = false, researchOn = true, demo = false }: AiContext): TourStep[] {
  const owner = role === "owner";
  const aiWorks = aiConfigured && aiOn;
  // The try-it workspace has no upload: its facts are already there, and the card says what it would do.
  const canUpload = aiWorks && !demo;
  const steps: TourStep[] = [
    {
      key: "facts",
      kind: "coach",
      title: "The fact sheet",
      body: owner
        ? canUpload
          ? "Drafts only state facts an owner verified. Upload your sponsorship packet, then verify each fact."
          : aiWorks
          ? "Drafts only state facts an owner verified. In your own workspace, AI can read them from your sponsorship packet."
          : "Drafts only state facts an owner verified. Add facts by hand here; turn AI on to read a packet."
        : "Drafts only state facts an owner verified; owners upload the packet and verify each fact here.",
      route: "facts",
      anchors: owner ? (aiWorks ? ["facts-upload", "facts-verify-all", "facts-add"] : ["facts-add", "facts-verify-all"]) : [],
      // The verified facts' own buttons (Unverify) stay usable beside the card.
      keep: [".lg-facts-list > li", '[aria-label^="Unverify"]', '[aria-label^="Verify"]'],
      ...(owner
        ? {
            // A verified fact first (what drafts may use), then the upload that adds more.
            ...(aiWorks ? { demo: "facts" as const, say: canUpload ? "Upload your packet here" : "A packet would go here" } : { demo: "point" as const, say: "Add a fact by hand" }),
            tip: canUpload
              ? "Choose your packet PDF, then press Upload and read. Each fact AI finds waits here until you verify it, and drafts use only verified facts."
              : aiWorks
              ? "In your own workspace you upload a packet PDF here. Each fact AI finds waits until you verify it, and drafts use only verified facts."
              : "Add a fact like your team's member count or a sponsor tier, then verify it.",
          }
        : {}),
    },
  ];

  // A company-page card: on the page when there is one, otherwise a drawing and where it will be.
  const onCompany = (step: Omit<TourStep, "kind" | "route"> & { illustration: Illustration; emptyBody: string }): TourStep => {
    const { emptyBody, ...card } = step;
    return empty ? { ...card, kind: "coach", route: null, anchors: [], open: undefined, body: emptyBody } : { ...card, kind: "coach", route: "company" };
  };

  if (aiWorks) {
    // A demo copy has no Smart import to show, so no card for it there.
    if (!demo) {
      steps.push({
        key: "smart",
        kind: "coach",
        title: "Smart import",
        body: "Messy notes column? Smart import reads stages and dates out of it.",
        route: "import",
        // Before a file is chosen, the drop zone; once the sample sheet is in (Show me loads it),
        // Smart import's switch.
        anchors: ["smart-switch", "import-drop", ".lg-impnote"],
        demo: "smart",
        say: "Smart import reads messy notes",
        tip: "Choose your tracker file as it is. Smart import then offers to read messy notes and status columns, and you check every row before anything is added.",
      });
    }
    steps.push(
      onCompany({
        key: "drafter",
        title: "Pitch Drafter",
        body: "Draft two emails from your verified facts. Nothing is sent from here.",
        emptyBody: "On a company page, once companies are in: two emails drafted from your verified facts.",
        anchors: ["#draft-email", "ai-tools"],
        open: "ai-tools",
        illustration: "draft",
        // The drafts, once they arrive below the button, stay clear of the card. Each letter on its
        // own, so the space under the shorter of two side-by-side drafts is free for the card.
        keep: [".lg-letter", ".lg-letters-slot"],
        spot: ['#draft-email button[type="submit"]'],
        demo: "draft",
        say: "Draft two emails",
        tip: "Press Draft two emails. Two versions appear, written from your fact sheet, ready to copy into your own email.",
      }),
      onCompany({
        key: "checker",
        title: "Fact check",
        body: "Every draft is checked; anything not backed by a verified fact is flagged.",
        emptyBody: "Every draft is checked; anything not backed by a verified fact is flagged.",
        // The check that found something first (the planted claim in a demo copy's draft 2).
        anchors: [".lg-claimcheck:has(.lg-flag)", ".lg-claimcheck", "#draft-email", "ai-tools"],
        open: "ai-tools",
        illustration: "check",
        // Until there is a draft to check, the card shows what a flagged line looks like, and Show
        // me points at it there instead of pressing Draft again like the card before.
        drawUnless: ".lg-claimcheck",
        keep: [".lg-letters", ".lg-claimcheck", ".lg-preview"],
        demo: "check",
        tip: "After you draft, anything underlined isn't backed by a verified fact. Fix it or cut it before you send.",
      }),
      ...(researchOn
        ? [
            onCompany({
              key: "research",
              title: "Who to contact",
              body: "A research brief from pages an owner approved; you choose what goes into notes.",
              emptyBody: "On a company page, once companies are in: a research brief from pages an owner approved.",
              anchors: ["research-brief", "ai-tools"],
              open: "ai-tools",
              illustration: "brief",
              demo: "preview",
              preview: "brief",
              say: "Research who to contact",
              tip: "Tick the pages to read and press Research who to contact. You choose which lines go into the company's notes.",
            }),
          ]
        : []),
      {
        key: "ask",
        kind: "coach",
        title: "Ask Coppice",
        body: "Ask about your pipeline in plain words. Anything it proposes waits for you to confirm.",
        route: "ask",
        anchors: ["ask-coppice"],
        // The answer appears above the box, and the Ask button sits beside it: the card keeps off both.
        keep: [".lg-askturn:last-child", ".lg-askgo"],
        demo: "ask",
        tip: 'Try "Who\'s overdue?", "Which companies replied but have no follow-up?" or "Plan my 30 minutes".',
      },
      {
        key: "stats",
        kind: "coach",
        title: "Explain these numbers",
        body: "Your stats in plain words. It uses one AI credit, only when you press the button.",
        route: "stats",
        anchors: ["explain-stats", "stats-verdict"],
        keep: ["stats-verdict", ".lg-explain-text"],
        demo: "explain",
        say: "Explain these numbers",
        tip: "Press Explain these numbers for a short read on which templates get replies and what to try next.",
      },
    );
  } else if (!aiConfigured) {
    steps.push({
      key: "ai-off",
      kind: "coach",
      title: "AI isn't working right now",
      body: "AI isn't working on Coppice right now. Everything else works as usual.",
      route: null,
      anchors: [],
    });
  } else {
    steps.push({
      key: "ai-off",
      kind: "coach",
      title: "AI is off",
      body: owner ? "AI is off for this workspace. Turn it on in Settings, under AI features." : "AI is off for this workspace. Everything else works as usual. An owner can turn it on in Settings.",
      route: null,
      anchors: [],
      link: owner ? { route: "settings", label: "Open Settings" } : undefined,
    });
  }

  // Owners only: the handoff to next year's board is theirs to build. It works with AI off, with
  // cards made from facts alone.
  if (owner) {
    steps.push({
      key: "capsule",
      kind: "coach",
      title: "Time Capsule",
      body: aiWorks
        ? "Your year as story cards, and the hand-off: AI reads notes into cards you approve before officers see them."
        : "Your year as story cards, and the hand-off to next year's board, with cards made from your facts.",
      route: "capsule",
      // The year's recap first (Show me opens it); the hand-off when the year has too little logged.
      anchors: ["capsule-recap-card", "#handoff", "capsule-handoff"],
      spot: ["capsule-recap"],
      keep: [".lg-cap-herobody"],
      demo: "recap",
      say: "Open your year",
      tip: "Press Open your year for the recap. At turnover, start the hand-off below with Who is leaving.",
    });
  }

  // Connecting is the basics' card; this one is about access: the owner's switch (at the top of
  // Connect your agents), and for officers the list of what agents changed, which every member sees.
  steps.push({
    key: "mcp",
    kind: "coach",
    title: "Agent access",
    body: owner
      ? demo
        ? "Agents stay off in the demo. In your own workspace, an owner switches them on at the top of Connect your agents, and every change one makes is listed here."
        : mcpOn
          ? "Agents are allowed here. Every change one makes is listed with its name, and you can switch them off for everyone."
          : "Agents are off here. Switch them on so members can connect Claude, ChatGPT or Cursor."
      : mcpOn
        ? "Every change an agent makes is listed here with its name. Disconnect yours here any time."
        : "Agents are off here until an owner switches them on. Then connect yours with the steps above.",
    route: "settings",
    // An owner: the switch at the top of Connect your agents, with the card beside it. An officer:
    // Agent access and activity, folded at the end of that section (pointing inside it opens it).
    anchors: owner ? ["mcp-switch", ".lg-agents-access", "mcp"] : [".lg-agents-access", "mcp"],
    // A phone, where there is no switch to point at: the whole block is taller than the window, so
    // the ring goes round the list of what agents changed.
    phoneAnchors: owner && !demo ? undefined : ["#set-mcp-changes ~ .lg-set-invites"],
    // Show me (officers) reads down the list of what agents changed; (owners) rests on the switch.
    ...(owner
      ? { spot: ['[data-tour="mcp-switch"] [role="switch"]'], say: demo ? "An owner switches this on" : "Allow agents here" }
      : { say: "Changes agents made show here" }),
    demo: "mcp",
    // It says where the list is: nothing to do yet.
    tipIsNote: true,
    tip: owner
      ? "The list of what agents changed, and your own connected agents, are under Agent access and activity at the end of this section."
      : "The address and the steps for each agent are in Connect your agents, just above.",
  });

  if (aiWorks) {
    steps.push({
      key: "usage",
      kind: "coach",
      title: "AI usage",
      body: "Each AI request uses one credit; a draft uses 2. They count for the last 30 days. Busy or timed-out requests are free.",
      route: "settings",
      anchors: [".lg-usage", "ai-usage"],
      say: "Credits used in the last 30 days",
      tip: "Owners can raise or lower the limit here. Each person also has a daily cap, so one busy officer can't use it all.",
    });
  }

  steps.push({
    key: "done",
    kind: "done",
    title: "That is the AI tour.",
    body: "Replay either tour from the account menu.",
    // Stays on the page of the last card.
    route: null,
    anchors: [],
    tryNext: [
      ...(aiWorks && !empty ? [{ label: "Draft an email with AI", to: "draft" as const }] : []),
      ...(aiWorks ? [{ label: "Ask who's overdue", to: "ask" as const }] : []),
      ...(demo ? [{ label: "Make your own workspace", to: "signin" as const }] : []),
    ],
  });
  return steps;
}

// The step a tour opens at: where the person left off, kept inside the list (the list can be
// shorter than it was, e.g. an owner made officer loses the invite card). It never opens on the
// done card: reaching that card is what finishes a tour, so a resume lands on the card before it.
export function resumeIndex(steps: readonly TourStep[], saved: number): number {
  if (steps.length === 0) return 0;
  const last = steps.at(-1)?.kind === "done" ? steps.length - 2 : steps.length - 1;
  return Math.max(0, Math.min(Math.max(0, last), Math.trunc(saved)));
}

// Whether the basics still gate this person in this workspace: never finished, or finished as an
// officer by someone who is an owner now (they see the invite card once).
export function basicsPending(progress: { basicsDoneAt: unknown; basicsRole: string | null } | null, role: TourRole): boolean {
  if (!progress || !progress.basicsDoneAt) return true;
  return progress.basicsRole === "member" && role === "owner";
}

// The CSS selector for one anchor: a data-tour value, or a selector as written.
export function anchorSelector(anchor: string): string {
  return /^[#.[]/.test(anchor) ? anchor : `[data-tour="${anchor}"]`;
}
