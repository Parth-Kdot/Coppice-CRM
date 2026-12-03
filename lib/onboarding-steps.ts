// The two onboarding tours as data: which cards there are, what each says, and which real control
// it points at. Pure (no database, no DOM), so the card lists are tested directly
// (tests/onboarding-steps.test.ts); components/ledger/tour.tsx draws them.
//
//   basicsSteps(ctx)  The basics, taken once on the first visit (someone who finished them in another
//                     workspace skips them; everyone else, existing members included, takes them once):
//                     welcome, queue, claim, log with a follow-up, board, add or import, search,
//                     (owners) invite, done. Officers get 8 cards, owners 9. An officer who finished
//                     them and is now an owner gets only the invite card.
//   aiSteps(ctx)      The optional AI tour, offered after the basics when AI works here (otherwise
//                     in Settings once an owner switches AI on, and always in the account menu), grouped by page so it moves as
//                     little as it can: fact sheet, Smart import, Pitch Drafter, Claim Checker, Who to
//                     contact (one company page), Ask Coppice, Explain these numbers (template stats), AI assistants,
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

export type Illustration = "queue" | "claim" | "log" | "board" | "check" | "draft" | "brief";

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
  // The label of the button that moves focus to the highlighted control.
  tryLabel?: string;
  // The data-tour of a collapsed disclosure to open when the card shows (the company page's AI tools).
  open?: string;
  // A link inside the card, for a card that sends you somewhere else (AI off: Settings).
  link?: { route: TourRoute; label: string };
};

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
};

export type AiContext = {
  role: TourRole;
  // The server has an AI key (lib/ai/client.ts isConfigured).
  aiConfigured: boolean;
  // An owner switched AI on for this workspace.
  aiOn: boolean;
  // An owner allowed outside AI assistants (MCP) for this workspace.
  mcpOn: boolean;
  // The workspace has no companies yet, so there is no company page to show.
  empty?: boolean;
  // The Who to contact brief is shown (lib/features.ts SHOW_RESEARCH_BRIEF). Off: no card for it.
  researchOn?: boolean;
};

export const ROUTE_LABELS: Record<TourRoute, string> = {
  queue: "Go to the queue",
  board: "Go to the board",
  company: "Open a company",
  import: "Go to Import",
  facts: "Go to Facts",
  ask: "Go to Ask Coppice",
  stats: "Go to Template stats",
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
};

export function basicsSteps({ role, empty, basicsRole, claimWindowDays = 14, aiCards, aiConfigured = true, aiOn = true }: BasicsContext): TourStep[] {
  // Finished as an officer, an owner now: the one card they have not seen.
  if (basicsRole === "member" && role === "owner") return [inviteStep];

  const steps: TourStep[] = [
    {
      key: "welcome",
      kind: "welcome",
      title: "Welcome",
      body: "Two minutes on how the team works here, then it is all yours.",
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
    },
    {
      key: "claim",
      kind: "coach",
      title: "Claim before you email",
      // An empty workspace has no Claim button yet: the card says where it will be.
      body: empty
        ? `Each company you add gets a Claim button. Claim before you email so nobody double-pitches. A claim lasts ${days(claimWindowDays)}.`
        : `Claim a company before you email so nobody double-pitches. A claim lasts ${days(claimWindowDays)}.`,
      route: "queue",
      anchors: empty ? [] : ["queue-claim"],
      illustration: "claim",
      tryLabel: "Try it",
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
      illustration: "log",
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
    },
    {
      key: "add",
      kind: "coach",
      title: "Add companies",
      body: "Bring in your sponsor spreadsheet or add one company. Look-alikes are caught for you.",
      route: "queue",
      // An owner's first-run checklist: the card points at its steps as a whole and sits under them,
      // so it never covers "Add a company" while it describes it.
      anchors: empty ? (role === "owner" ? ["firstrun-steps", "firstrun-import"] : ["firstrun-add"]) : ["add-menu"],
      phoneAnchors: empty ? undefined : ["tab-add"],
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
    },
  ];
  if (role === "owner") steps.push(inviteStep);
  steps.push({
    key: "done",
    kind: "done",
    title: "You are set.",
    body:
      aiConfigured && aiOn
        ? aiCards
          ? `Recommended next: the AI tour, ${aiCards} short cards.`
          : "Recommended next: the AI tour."
        : aiConfigured && role === "owner"
          ? "When you switch AI on in Settings, you'll be offered a short tour of what it does."
          : "Replay this tour any time from the account menu.",
    // Shown on whatever page the last card left you (often Settings with the invite form open), so
    // finishing never takes away what you were just doing.
    route: null,
    anchors: [],
  });
  return steps;
}

export function aiSteps({ role, aiConfigured, aiOn, mcpOn, empty = false, researchOn = true }: AiContext): TourStep[] {
  const owner = role === "owner";
  const aiWorks = aiConfigured && aiOn;
  const steps: TourStep[] = [
    {
      key: "facts",
      kind: "coach",
      title: "The fact sheet",
      body: owner
        ? aiWorks
          ? "Drafts only state facts an owner verified. Upload your sponsorship packet, then verify each fact."
          : "Drafts only state facts an owner verified. Add facts by hand here; turn AI on to read a packet."
        : "Drafts only state facts an owner verified; owners upload the packet and verify each fact here.",
      route: "facts",
      anchors: owner ? (aiWorks ? ["facts-upload", "facts-verify-all", "facts-add"] : ["facts-add", "facts-verify-all"]) : [],
    },
  ];

  // A company-page card: on the page when there is one, otherwise a drawing and where it will be.
  const onCompany = (step: Omit<TourStep, "kind" | "route"> & { illustration: Illustration; emptyBody: string }): TourStep => {
    const { emptyBody, ...card } = step;
    return empty ? { ...card, kind: "coach", route: null, anchors: [], open: undefined, body: emptyBody } : { ...card, kind: "coach", route: "company" };
  };

  if (aiWorks) {
    steps.push(
      {
        key: "smart",
        kind: "coach",
        title: "Smart import",
        body: "Messy notes column? Smart import reads stages and dates out of it.",
        route: "import",
        anchors: ["smart-switch", "import-drop"],
      },
      onCompany({
        key: "drafter",
        title: "Pitch Drafter",
        body: "Draft two emails from your verified facts. Nothing is sent from here.",
        emptyBody: "On a company page, once companies are in: two emails drafted from your verified facts.",
        anchors: ["#draft-email", "ai-tools"],
        open: "ai-tools",
        illustration: "draft",
      }),
      onCompany({
        key: "checker",
        title: "Claim Checker",
        body: "Every draft is checked; anything not backed by a verified fact is flagged.",
        emptyBody: "Every draft is checked; anything not backed by a verified fact is flagged.",
        anchors: [".lg-claimcheck"],
        open: "ai-tools",
        illustration: "check",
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
      },
      {
        key: "stats",
        kind: "coach",
        title: "Explain these numbers",
        body: "Template stats in plain words. It uses one AI call, only when you press the button.",
        route: "stats",
        anchors: ["explain-stats", "stats-verdict"],
      },
    );
  } else if (!aiConfigured) {
    steps.push({
      key: "ai-off",
      kind: "coach",
      title: "AI is not set up yet",
      body: owner
        ? "AI is not set up on this server yet, so drafting, checking and research are off. Everything else works."
        : "AI is not available here yet. Everything else works.",
      route: null,
      anchors: [],
    });
  } else {
    steps.push({
      key: "ai-off",
      kind: "coach",
      title: "AI is off",
      body: owner ? "AI is off for this workspace. Turn it on in Settings, under AI." : "AI is not available here yet. Everything else works.",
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
        ? "At turnover, hand the year on: AI reads notes into cards, and you approve each before officers see it."
        : "At turnover, hand the year on with cards made from facts. With AI on, it also reads your notes.",
      route: "capsule",
      anchors: ["capsule-handoff", "capsule-recap"],
    });
  }

  steps.push({
    key: "mcp",
    kind: "coach",
    title: "AI assistants",
    body: owner
      ? mcpOn
        ? "AI assistants are allowed here: each person connects their own to work in Coppice from chat."
        : "Connect an AI assistant to work in Coppice from chat. Switch it on here."
      : mcpOn
        ? "You can connect an AI assistant to work in Coppice from chat; this section shows how."
        : "An AI assistant can work in Coppice from chat once an owner switches it on here.",
    route: "settings",
    // Inside the collapsed section: pointing at it opens it, so the switch (or the steps) shows.
    anchors: owner ? [".lg-mcpset", ".lg-set-mcp", "mcp"] : [".lg-set-mcp", "mcp"],
  });

  if (aiWorks) {
    steps.push({
      key: "usage",
      kind: "coach",
      title: "AI usage",
      body: "Calls that reach the AI count toward the limit for the last 30 days. A Draft uses 2; busy or timed-out calls are free.",
      route: "settings",
      anchors: [".lg-usage", "ai-usage"],
    });
  }

  steps.push({
    key: "done",
    kind: "done",
    title: "That is the AI tour.",
    body: "Replay either tour from the account menu.",
    // Stays on the page of the last card, like the basics' done card.
    route: null,
    anchors: [],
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
