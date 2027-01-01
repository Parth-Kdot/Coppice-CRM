import { describe, expect, it, test } from "vitest";
import { autoOpenView, bestPlace, isEditable, placeCard, scrollTarget } from "@/components/ledger/tour-logic";
import { aiSteps, anchorSelector, basicsPending, basicsSteps, resumeIndex, type AiContext, type BasicsContext } from "@/lib/onboarding-steps";

// The tours' card lists and the coach card's placement rules, without a database or a browser.

const keys = (steps: { key: string }[]) => steps.map((s) => s.key);

describe("basicsSteps", () => {
  test.each<[string, BasicsContext, string[]]>([
    ["an officer", { role: "member", empty: false, basicsRole: null }, ["welcome", "queue", "claim", "log", "board", "add", "search", "agents", "done"]],
    ["an owner", { role: "owner", empty: false, basicsRole: null }, ["welcome", "queue", "claim", "log", "board", "add", "search", "invite", "agents", "done"]],
    // Invites are off in a demo copy: no card that only says so.
    ["an owner in a demo copy", { role: "owner", empty: false, basicsRole: null, demo: true }, ["welcome", "queue", "claim", "log", "board", "add", "search", "agents", "done"]],
    ["an officer, empty workspace", { role: "member", empty: true, basicsRole: null }, ["welcome", "queue", "claim", "log", "board", "add", "search", "agents", "done"]],
    ["an owner, empty workspace", { role: "owner", empty: true, basicsRole: null }, ["welcome", "queue", "claim", "log", "board", "add", "search", "invite", "agents", "done"]],
    ["an officer who finished them, replaying", { role: "member", empty: false, basicsRole: "member" }, ["welcome", "queue", "claim", "log", "board", "add", "search", "agents", "done"]],
    ["an owner who finished them as an owner", { role: "owner", empty: false, basicsRole: "owner" }, ["welcome", "queue", "claim", "log", "board", "add", "search", "invite", "agents", "done"]],
    ["an officer made owner after finishing", { role: "owner", empty: false, basicsRole: "member" }, ["invite"]],
    ["an owner made officer after finishing", { role: "member", empty: false, basicsRole: "owner" }, ["welcome", "queue", "claim", "log", "board", "add", "search", "agents", "done"]],
  ])("%s", (_, ctx, expected) => {
    expect(keys(basicsSteps(ctx))).toEqual(expected);
  });

  it("officers get 9 cards and owners 10; the first is the welcome and the last the done card", () => {
    const officer = basicsSteps({ role: "member", empty: false, basicsRole: null });
    const owner = basicsSteps({ role: "owner", empty: false, basicsRole: null });
    expect([officer.length, owner.length]).toEqual([9, 10]);
    for (const steps of [officer, owner]) {
      expect(steps[0].kind).toBe("welcome");
      expect(steps.at(-1)?.kind).toBe("done");
      expect(steps.slice(1, -1).every((s) => s.kind === "coach")).toBe(true);
    }
  });

  it("an empty workspace points at the first-run panel and draws what isn't there yet", () => {
    const owner = basicsSteps({ role: "owner", empty: true, basicsRole: null });
    const officer = basicsSteps({ role: "member", empty: true, basicsRole: null });
    const by = (steps: ReturnType<typeof basicsSteps>, key: string) => steps.find((s) => s.key === key)!;
    expect(by(owner, "queue").anchors).toEqual(["firstrun"]);
    expect(by(owner, "claim").anchors).toEqual([]);
    expect(by(owner, "claim").illustration).toBe("claim");
    expect(by(owner, "log").anchors).toEqual([]);
    expect(by(owner, "log").route).toBeNull();
    expect(by(owner, "board").illustration).toBe("board");
    // The checklist's steps as a whole, so the card sits below them instead of over "Add a company".
    // Ending on the panel itself, so the card keeps its place if the panel's inner hooks change.
    expect(by(owner, "add").anchors).toEqual(["firstrun-steps", "firstrun-import", "firstrun"]);
    expect(by(officer, "add").anchors).toEqual(["firstrun-add", "firstrun"]);
  });

  it("anchors on the data-tour hooks, phone first where the control moves", () => {
    const steps = basicsSteps({ role: "owner", empty: false, basicsRole: null });
    const by = (key: string) => steps.find((s) => s.key === key)!;
    expect(by("queue").anchors).toEqual(["queue-list"]);
    // Fresh leads, opened by the card, so its Claim buttons are in view; any Claim button otherwise.
    expect(by("claim").anchors).toEqual(["#fresh", "queue-claim"]);
    expect(by("claim").open).toBe("#fresh");
    expect(by("log").anchors).toEqual(["log-outreach", "log-followup", "company-claim"]);
    expect(by("log").route).toBe("company");
    expect(by("board").route).toBe("board");
    expect(by("add").anchors).toEqual(["add-menu"]);
    expect(by("add").phoneAnchors).toEqual(["tab-add"]);
    expect(by("search").phoneAnchors).toEqual(["search-tab"]);
    expect(by("invite").route).toBe("settings");
    expect(by("invite").anchors[0]).toBe("invite");
  });

  it("an empty board isn't visited just to show a drawing", () => {
    expect(basicsSteps({ role: "member", empty: true, basicsRole: null }).find((s) => s.key === "board")?.route).toBeNull();
  });

  it("says what fits: a phone taps Search, the log card speaks to the claim banner, the done card counts the AI tour", () => {
    const steps = basicsSteps({ role: "member", empty: false, basicsRole: null, aiCards: 7 });
    expect(steps.find((s) => s.key === "search")?.phoneBody).toBe("Tap Search to find any company from anywhere.");
    expect(steps.find((s) => s.key === "log")?.anchorBody).toMatchObject({ anchor: "company-claim", body: expect.stringMatching(/^Claim it, then log/) });
    expect(steps.at(-1)?.body).toBe("Recommended next: the AI tour, 7 short cards.");
  });

  it("without AI working here, the done card doesn't offer the AI tour now", () => {
    for (const role of ["owner", "member"] as const) {
      const unset = basicsSteps({ role, empty: false, basicsRole: null, aiCards: 3, aiConfigured: false }).at(-1)?.body ?? "";
      expect(unset).toBe("Replay this tour any time from the account menu.");
    }
    // AI is off for the workspace: an owner is told the AI tour comes when they switch AI on.
    const owner = basicsSteps({ role: "owner", empty: false, basicsRole: null, aiCards: 3, aiConfigured: true, aiOn: false }).at(-1)?.body ?? "";
    expect(owner).toMatch(/When you switch AI on in Settings/);
    const officer = basicsSteps({ role: "member", empty: false, basicsRole: null, aiCards: 3, aiConfigured: true, aiOn: false }).at(-1)?.body ?? "";
    expect(officer).toBe("Replay this tour any time from the account menu.");
    for (const body of [owner, officer]) expect(body).not.toMatch(/Recommended|short cards/);
  });

  it("an empty workspace says what the claim, log and board cards will show once companies are in", () => {
    const steps = basicsSteps({ role: "owner", empty: true, basicsRole: null, claimWindowDays: 14 });
    const by = (key: string) => steps.find((s) => s.key === key)!;
    expect(by("claim").body).toMatch(/^Each company you add gets a Claim button\./);
    expect(by("claim").body).toContain("A claim lasts 14 days.");
    expect(by("log").body).toMatch(/will have a Log outreach form/);
    expect(by("board").body).toMatch(/^Once companies are in/);
    for (const step of steps) expect(step.body.length).toBeLessThanOrEqual(120);
  });

  test.each([1, 14, 60])("the claim card says how long a claim lasts (%i)", (days) => {
    const claim = basicsSteps({ role: "member", empty: false, basicsRole: null, claimWindowDays: days }).find((s) => s.key === "claim")!;
    expect(claim.body).toContain(`A claim lasts ${days} ${days === 1 ? "day" : "days"}.`);
  });

  it("every card is a short title and one plain sentence or two", () => {
    for (const role of ["owner", "member"] as const)
      for (const step of [...basicsSteps({ role, empty: false, basicsRole: null }), ...aiSteps({ role, aiConfigured: true, aiOn: true, mcpOn: false })]) {
        expect(step.title.length).toBeLessThanOrEqual(30);
        expect(step.body.length).toBeLessThanOrEqual(120);
      }
  });
});

describe("aiSteps", () => {
  test.each<[string, AiContext, string[]]>([
    ["AI on, owner", { role: "owner", aiConfigured: true, aiOn: true, mcpOn: true }, ["facts", "smart", "drafter", "checker", "research", "ask", "stats", "capsule", "mcp", "usage", "done"]],
    ["AI on, officer", { role: "member", aiConfigured: true, aiOn: true, mcpOn: true }, ["facts", "smart", "drafter", "checker", "research", "ask", "stats", "mcp", "usage", "done"]],
    ["AI on, research brief switched off", { role: "owner", aiConfigured: true, aiOn: true, mcpOn: true, researchOn: false }, ["facts", "smart", "drafter", "checker", "ask", "stats", "capsule", "mcp", "usage", "done"]],
    ["AI off for the workspace", { role: "owner", aiConfigured: true, aiOn: false, mcpOn: false }, ["facts", "ai-off", "capsule", "mcp", "done"]],
    ["AI not set up on the server", { role: "owner", aiConfigured: false, aiOn: true, mcpOn: false }, ["facts", "ai-off", "capsule", "mcp", "done"]],
    ["AI not set up, officer", { role: "member", aiConfigured: false, aiOn: false, mcpOn: false }, ["facts", "ai-off", "mcp", "done"]],
  ])("%s", (_, ctx, expected) => {
    expect(keys(aiSteps(ctx))).toEqual(expected);
  });

  it("the Time Capsule card is for owners only, points at the year's recap then the handoff, and reads right with AI off", () => {
    const on = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false }).find((s) => s.key === "capsule")!;
    const off = aiSteps({ role: "owner", aiConfigured: true, aiOn: false, mcpOn: false }).find((s) => s.key === "capsule")!;
    expect(on.route).toBe("capsule");
    // The year's recap (Show me opens it), then the whole Hand off panel when the year is too new.
    expect(on.anchors).toEqual(["capsule-recap-card", "#handoff", "capsule-handoff"]);
    expect(on.spot).toEqual(["capsule-recap"]);
    expect(on.body).toMatch(/AI reads notes into cards/);
    expect(off.body).toMatch(/cards made from your facts/);
    for (const ai of [true, false]) expect(aiSteps({ role: "member", aiConfigured: true, aiOn: ai, mcpOn: false }).some((s) => s.key === "capsule")).toBe(false);
  });

  it("with AI off, owners are sent to Settings and officers told everything else works", () => {
    const owner = aiSteps({ role: "owner", aiConfigured: true, aiOn: false, mcpOn: false }).find((s) => s.key === "ai-off")!;
    const officer = aiSteps({ role: "member", aiConfigured: true, aiOn: false, mcpOn: false }).find((s) => s.key === "ai-off")!;
    expect(owner.body).toBe("AI is off for this workspace. Turn it on in Settings, under AI features.");
    expect(owner.link?.route).toBe("settings");
    expect(officer.body).toBe("AI is off for this workspace. Everything else works as usual. An owner can turn it on in Settings.");
    expect(officer.link).toBeUndefined();
  });

  it("with no AI key on the server, nobody is told to switch it on", () => {
    for (const role of ["owner", "member"] as const) {
      const card = aiSteps({ role, aiConfigured: false, aiOn: true, mcpOn: false }).find((s) => s.key === "ai-off")!;
      expect(card.body).not.toMatch(/turn it on/i);
      expect(card.link).toBeUndefined();
    }
  });

  test.each<[string, AiContext, RegExp]>([
    ["owner, MCP off", { role: "owner", aiConfigured: true, aiOn: true, mcpOn: false }, /Switch them on so members can connect/],
    ["owner, MCP on", { role: "owner", aiConfigured: true, aiOn: true, mcpOn: true }, /are allowed here/],
    ["officer, MCP off", { role: "member", aiConfigured: true, aiOn: true, mcpOn: false }, /until an owner switches them on/],
    ["officer, MCP on", { role: "member", aiConfigured: true, aiOn: true, mcpOn: true }, /Disconnect yours here/],
  ])("the agent access card for %s", (_, ctx, wording) => {
    const mcp = aiSteps(ctx).find((s) => s.key === "mcp")!;
    expect(mcp.body).toMatch(wording);
    expect(mcp.route).toBe("settings");
  });

  it("officers read about the fact sheet; owners are pointed at the upload", () => {
    const owner = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false })[0];
    const officer = aiSteps({ role: "member", aiConfigured: true, aiOn: true, mcpOn: false })[0];
    expect(owner.anchors[0]).toBe("facts-upload");
    expect(officer.anchors).toEqual([]);
    expect(officer.body).toMatch(/owners upload/);
  });

  it("the Ask Coppice card points at the question box and is only in the tour when AI works", () => {
    const on = aiSteps({ role: "member", aiConfigured: true, aiOn: true, mcpOn: false }).find((s) => s.key === "ask")!;
    expect(on).toMatchObject({ route: "ask", anchors: ["ask-coppice"], kind: "coach" });
    expect(aiSteps({ role: "owner", aiConfigured: true, aiOn: false, mcpOn: false }).some((s) => s.key === "ask")).toBe(false);
    expect(aiSteps({ role: "owner", aiConfigured: false, aiOn: true, mcpOn: false }).some((s) => s.key === "ask")).toBe(false);
  });

  it("the company-page cards open the AI tools first", () => {
    const steps = aiSteps({ role: "member", aiConfigured: true, aiOn: true, mcpOn: false });
    for (const key of ["drafter", "checker", "research"]) expect(steps.find((s) => s.key === key)?.open).toBe("ai-tools");
  });

  it("grouped by page: each page is visited once, and the done card stays on the last card's page", () => {
    const routes = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false }).map((s) => s.route);
    expect(routes).toEqual(["facts", "import", "company", "company", "company", "ask", "stats", "capsule", "settings", "settings", null]);
    // The basics end back on the queue, where there is work to try, not on Settings.
    expect(basicsSteps({ role: "owner", empty: false, basicsRole: null }).at(-1)?.route).toBe("queue");
  });

  it("with no company yet, the company-page cards draw what they will show and stay put", () => {
    const steps = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false, empty: true });
    for (const key of ["drafter", "checker", "research"]) {
      const card = steps.find((s) => s.key === key)!;
      expect(card).toMatchObject({ route: null, anchors: [], open: undefined });
      expect(card.illustration).toBeDefined();
    }
    expect(steps.find((s) => s.key === "drafter")?.body).toMatch(/once companies are in/);
  });

  it("with AI off, the owner's fact sheet card says to add facts by hand, not to upload a packet", () => {
    const off = aiSteps({ role: "owner", aiConfigured: true, aiOn: false, mcpOn: false })[0];
    expect(off.body).toMatch(/Add facts by hand here; turn AI on to read a packet/);
    expect(off.anchors[0]).toBe("facts-add");
  });

  it("the stats card points at the Explain button, on the stats page, for officers and owners alike", () => {
    for (const role of ["owner", "member"] as const) {
      const card = aiSteps({ role, aiConfigured: true, aiOn: true, mcpOn: false }).find((s) => s.key === "stats")!;
      expect(card).toMatchObject({ kind: "coach", route: "stats", title: "Explain these numbers" });
      expect(card.anchors[0]).toBe("explain-stats");
      expect(card.body).toMatch(/one AI credit/);
    }
  });

  it("with AI off or not set up, there is no stats card", () => {
    for (const ctx of [{ aiConfigured: true, aiOn: false }, { aiConfigured: false, aiOn: true }]) {
      expect(keys(aiSteps({ role: "owner", mcpOn: false, ...ctx }))).not.toContain("stats");
    }
  });

  it("the agent access and usage cards point at the owner's switch or inside their sections, so the section opens", () => {
    const owner = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false });
    // An owner's card points at the agents switch at the top of Connect your agents, then the
    // access subsection if the switch isn't drawn.
    expect(owner.find((s) => s.key === "mcp")?.anchors).toEqual(["mcp-switch", ".lg-agents-access", "mcp"]);
    // Show me rests on the switch itself.
    expect(owner.find((s) => s.key === "mcp")?.spot).toEqual(['[data-tour="mcp-switch"] [role="switch"]']);
    expect(owner.find((s) => s.key === "usage")?.anchors[0]).toBe(".lg-usage");
    expect(owner.find((s) => s.key === "usage")?.body).toMatch(/last 30 days/);
  });
});

describe("connect your agents and the principles", () => {
  it("every member, officer or owner, gets the Connect your agents card last, in Settings, about what an agent does", () => {
    for (const role of ["member", "owner"] as const) {
      const steps = basicsSteps({ role, empty: false, basicsRole: null });
      const at = steps.findIndex((s) => s.key === "agents");
      expect(steps[at + 1].kind).toBe("done");
      // The ring goes round the example chat, not the switched-off connect box.
      expect(steps[at]).toMatchObject({ kind: "coach", route: "settings", anchors: [".lg-agents-example", "connect-agents"], demo: "agents" });
      expect(steps[at].tip).toMatch(/custom connector/);
    }
  });

  it("the basics' done card closes on the three principles, word for word", () => {
    const done = basicsSteps({ role: "member", empty: false, basicsRole: null }).at(-1)!;
    expect(done.principles).toEqual({
      title: "Built for agents. Answerable to people.",
      lines: ["Every door a person has, an agent has too.", "The model writes the words. Code writes the facts.", "AI proposes. A person commits."],
    });
  });

  it("the tips match the workspace: demo connecting is off, and search only points at Ask Coppice when AI works", () => {
    const find = (ctx: BasicsContext, key: string) => basicsSteps(ctx).find((s) => s.key === key)!;
    const base = { role: "member", empty: false, basicsRole: null } as const;
    expect(find({ ...base, demo: true }, "agents").tip).toMatch(/off in the demo/);
    expect(find({ ...base, demo: true }, "agents").tip).toMatch(/custom connector/);
    expect(find({ ...base, demo: false }, "agents").tip).not.toMatch(/demo/);
    // Agents start off: an owner is sent to the switch, an officer told an owner turns it on.
    expect(find({ ...base, role: "owner" }, "agents").tip).toMatch(/Switch on Allow agents/);
    expect(find(base, "agents").tip).toMatch(/an owner switches them on/);
    expect(find({ ...base, aiConfigured: true, aiOn: true }, "search").tip).toMatch(/Ask Coppice/);
    expect(find({ ...base, aiConfigured: true, aiOn: false }, "search").tip).not.toMatch(/Ask Coppice/);
    expect(find({ ...base, aiConfigured: false, aiOn: true }, "search").tip).not.toMatch(/Ask Coppice/);
  });

  it("the AI tour's agent card is about access, and doesn't repeat the connecting steps", () => {
    const officer = aiSteps({ role: "member", aiConfigured: true, aiOn: true, mcpOn: true }).find((s) => s.key === "mcp")!;
    expect(officer.title).toBe("Agent access");
    // The ring goes round the whole access subsection, not one control inside it.
    expect(officer.anchors[0]).toBe(".lg-agents-access");
    expect(officer.tip).toMatch(/Connect your agents/);
  });
});

describe("resuming and gating", () => {
  const steps = basicsSteps({ role: "member", empty: false, basicsRole: null });
  test.each([
    [0, 0],
    [3, 3],
    [7, 7],
    // The done card (8) is never resumed onto: reaching it is what finishes the tour.
    [8, 7],
    [12, 7],
    [-2, 0],
    [2.7, 2],
  ])("saved step %s opens card %s", (saved, expected) => {
    expect(resumeIndex(steps, saved)).toBe(expected);
  });

  test.each<[string, Parameters<typeof basicsPending>[0], "owner" | "member", boolean]>([
    ["no row", null, "member", true],
    ["started, not finished", { basicsDoneAt: null, basicsRole: null }, "owner", true],
    ["finished as officer, still officer", { basicsDoneAt: new Date(), basicsRole: "member" }, "member", false],
    ["finished as officer, owner now", { basicsDoneAt: new Date(), basicsRole: "member" }, "owner", true],
    ["finished as owner, officer now", { basicsDoneAt: new Date(), basicsRole: "owner" }, "member", false],
    ["finished as owner", { basicsDoneAt: new Date(), basicsRole: "owner" }, "owner", false],
  ])("basics due: %s", (_, progress, role, expected) => {
    expect(basicsPending(progress, role)).toBe(expected);
  });

  test.each([
    ["queue-list", '[data-tour="queue-list"]'],
    ["#draft-email", "#draft-email"],
    [".lg-usage", ".lg-usage"],
    ['[aria-labelledby="set-mcp"]', '[aria-labelledby="set-mcp"]'],
  ])("anchor %s is the selector %s", (anchor, selector) => {
    expect(anchorSelector(anchor)).toBe(selector);
  });
});

describe("the coach card's placement", () => {
  const viewport = { width: 1280, height: 900 };
  const card = { width: 340, height: 200 };

  it("sits under a small control, never over it", () => {
    const at = placeCard({ anchor: { top: 100, left: 300, width: 120, height: 40 }, card, viewport, phone: false });
    expect(at).toEqual({ place: "beside", left: 300, top: 154 });
  });

  it("flips above a control near the bottom of the screen", () => {
    const at = placeCard({ anchor: { top: 800, left: 300, width: 120, height: 40 }, card, viewport, phone: false });
    expect(at.place).toBe("beside");
    if (at.place === "beside") expect(at.top + card.height).toBeLessThanOrEqual(800);
  });

  it("stays inside the screen at the right edge", () => {
    const at = placeCard({ anchor: { top: 100, left: 1200, width: 60, height: 40 }, card, viewport, phone: false });
    expect(at.place === "beside" && at.left + card.width).toBeLessThanOrEqual(viewport.width - 16);
  });

  test.each([
    ["a tall control (the queue)", { top: 120, left: 100, width: 800, height: 700 }, "dock"],
    // Centred, a card with no control covered the first-run checklist's Add and Invite buttons at 1280.
    ["no control on this page", null, "dock"],
  ])("docks or centres for %s", (_, anchor, place) => {
    expect(placeCard({ anchor, card, viewport, phone: false }).place).toBe(place);
  });

  it("no room on either side: docked in the corner rather than covering the control", () => {
    expect(placeCard({ anchor: { top: 300, left: 100, width: 200, height: 300 }, card: { width: 340, height: 320 }, viewport, phone: false }).place).toBe("dock");
  });

  it("a tall control: the free card finds the empty corner instead of covering its rows", () => {
    // Rows fill the left 900px of the page; the right column is empty.
    const rows = { box: { top: 120, left: 100, width: 800, height: 700 }, weight: 6 };
    const at = bestPlace({ bounds: { left: 100, top: 80, right: 1264, bottom: 884 }, card, obstacles: [rows], near: rows.box });
    expect(at.covered).toBe(0);
    expect(at.left).toBeGreaterThanOrEqual(900);
  });

  it("no free space at all: reports how much it covers, so the card can go compact", () => {
    const wall = { box: { top: 0, left: 0, width: 1280, height: 900 }, weight: 6 };
    const at = bestPlace({ bounds: { left: 16, top: 16, right: 1264, bottom: 884 }, card, obstacles: [wall], near: null });
    expect(at.covered).toBe(card.width * card.height);
  });

  it("doesn't hop to a spot that is only a little better", () => {
    const text = { box: { top: 400, left: 300, width: 400, height: 40 }, weight: 1 };
    const bounds = { left: 16, top: 16, right: 1264, bottom: 884 };
    const first = bestPlace({ bounds, card, obstacles: [text], near: text.box });
    const again = bestPlace({ bounds, card, obstacles: [text], near: text.box, current: { left: first.left + 24, top: first.top } });
    expect(again.left).toBe(first.left + 24);
  });

  it("is always the bottom sheet on a phone", () => {
    expect(placeCard({ anchor: { top: 100, left: 10, width: 100, height: 40 }, card, viewport: { width: 375, height: 812 }, phone: true })).toEqual({ place: "sheet" });
  });
});

describe("never interrupting", () => {
  test.each([
    [false, false, "card"],
    [true, false, "pill"],
    [false, true, "pill"],
    [true, true, "pill"],
  ] as const)("text field focused %s, dialog open %s: %s", (editableFocused, dialogOpen, view) => {
    expect(autoOpenView({ editableFocused, dialogOpen })).toBe(view);
  });

  test.each([
    [{ tagName: "INPUT", type: "text" }, true],
    [{ tagName: "INPUT", type: "email" }, true],
    [{ tagName: "INPUT", type: "" }, true],
    [{ tagName: "INPUT", type: "checkbox" }, false],
    [{ tagName: "INPUT", type: "radio" }, false],
    [{ tagName: "TEXTAREA" }, true],
    [{ tagName: "SELECT" }, true],
    [{ tagName: "DIV", isContentEditable: true }, true],
    [{ tagName: "BUTTON" }, false],
    [{ tagName: "BODY" }, false],
  ])("%o is a place someone types: %s", (el, expected) => {
    expect(isEditable(el)).toBe(expected);
  });
  it("nothing focused is not typing", () => expect(isEditable(null)).toBe(false));

  test.each([
    ["already in view", { top: 200, height: 40, scrollY: 0, viewTop: 8, viewBottom: 500 }, null],
    ["below the band: centred in it", { top: 900, height: 40, scrollY: 100, viewTop: 8, viewBottom: 408 }, 812],
    ["above the band", { top: -300, height: 40, scrollY: 1000, viewTop: 8, viewBottom: 408 }, 512],
    ["taller than the band: its top at the band's top", { top: 600, height: 900, scrollY: 0, viewTop: 8, viewBottom: 408 }, 592],
    ["never above the page", { top: -50, height: 40, scrollY: 20, viewTop: 8, viewBottom: 408 }, 0],
  ])("scrolling: %s", (_, input, expected) => {
    expect(scrollTarget(input)).toBe(expected);
  });
});

describe("Show me", () => {
  const basics = basicsSteps({ role: "owner", empty: false, basicsRole: null });
  const ai = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: true });
  const by = (steps: ReturnType<typeof basicsSteps>, key: string) => steps.find((s) => s.key === key)!;

  it("every basics card with a control acts something out and leaves a tip to try", () => {
    expect(Object.fromEntries(basics.filter((s) => s.kind === "coach").map((s) => [s.key, s.demo]))).toEqual({
      queue: "walk",
      claim: "claim",
      log: "log",
      board: "board",
      add: "add",
      search: "search",
      invite: "invite",
      agents: "agents",
    });
    for (const step of basics.filter((s) => s.kind === "coach")) expect(step.tip, step.key).toMatch(/\S/);
  });

  it("the claim card points at a Claim button in Fresh leads, and never swaps itself for a drawing there", () => {
    const claim = by(basics, "claim");
    expect(claim.spot?.[0]).toBe('#fresh [data-tour="queue-claim"]');
    expect(claim.tip).toMatch(/^Press Claim/);
  });

  it("the AI cards act on the real page; only what can't run there plays a drawing", () => {
    const demos = Object.fromEntries(ai.filter((s) => s.kind === "coach").map((s) => [s.key, s.demo]));
    expect(demos).toEqual({
      facts: "facts",
      smart: "smart",
      drafter: "draft",
      checker: "check",
      research: "preview",
      ask: "ask",
      stats: "explain",
      capsule: "recap",
      mcp: "mcp",
      usage: undefined,
    });
    // Smart import drives the real importer with the sample sheet, so it draws nothing; the research
    // brief is off by default and is drawn in the card.
    expect(by(ai, "smart").preview).toBeUndefined();
    expect(by(ai, "smart").anchors).toContain("import-drop");
    expect(by(ai, "research").preview).toBeDefined();
    // Every card that may only rest on its button (a real workspace) has a caption for it.
    for (const key of ["facts", "drafter", "stats", "capsule", "mcp", "usage"]) expect(by(ai, key).say, key).toMatch(/\S/);
    // The result a card makes is kept clear of the card.
    expect(by(ai, "drafter").keep).toContain(".lg-letter");
    expect(by(ai, "ask").keep).toContain(".lg-askturn:last-child");
    expect(by(ai, "stats").keep).toContain(".lg-explain-text");
    // Resting on a button always says something beside the pointer.
    for (const step of [...basics, ...ai]) if (step.demo === "point") expect(step.say, step.key).toMatch(/\S/);
    expect(by(basics, "claim").say).toMatch(/Claim/);
  });

  it("the demo's Agent access card says an owner switches it on in their own workspace", () => {
    const demo = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false, demo: true });
    expect(by(demo, "mcp").body).toContain("In your own workspace, an owner switches them on");
    expect(by(ai, "mcp").body).not.toMatch(/demo/);
  });

  it("the basics end on \"You're ready.\" back on the queue, with the principles and real things to try next", () => {
    expect(basics.at(-1)).toMatchObject({ kind: "done", title: "You're ready.", route: "queue" });
    expect(basics.at(-1)?.principles?.lines).toHaveLength(3);
    expect(basics.at(-1)?.tryNext?.map((t) => t.to)).toEqual(["fresh", "draft", "ask"]);
    // A demo copy also offers a workspace of your own; with AI off, nothing AI is offered.
    expect(basicsSteps({ role: "member", empty: false, basicsRole: null, demo: true }).at(-1)?.tryNext?.at(-1)).toEqual({ label: "Make your own workspace", to: "signin" });
    expect(basicsSteps({ role: "member", empty: false, basicsRole: null, aiOn: false }).at(-1)?.tryNext?.map((t) => t.to)).toEqual(["fresh"]);
    const empty = basicsSteps({ role: "owner", empty: true, basicsRole: null }).at(-1);
    expect(empty?.body).toMatch(/^Next: bring in your sponsor list/);
    expect(empty?.tryNext?.map((t) => t.to)).toEqual(["new"]);
  });

  it("an owner whose companies are all samples is pointed at their own list first", () => {
    const last = (ctx: object) => basicsSteps({ role: "owner", empty: false, basicsRole: null, ...ctx }).at(-1)?.tryNext?.map((t) => t.to);
    expect(last({ samplesOnly: true })?.slice(0, 2)).toEqual(["import", "invite"]);
    expect(last({})).not.toContain("import");
    expect(last({ samplesOnly: true, role: "member" })).not.toContain("import");
    expect(last({ samplesOnly: true, demo: true })).not.toContain("import");
  });

  it("the demo has no Smart import card, and its notes are not called the person's turn", () => {
    const demo = aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false, demo: true });
    expect(demo.map((s) => s.key)).not.toContain("smart");
    expect(ai.map((s) => s.key)).toContain("smart");
    expect(by(demo, "mcp").tipIsNote).toBe(true);
    expect(by(basicsSteps({ role: "owner", empty: false, basicsRole: null, demo: true }), "agents").tipIsNote).toBe(true);
    expect(by(basics, "agents").tipIsNote).toBeUndefined();
  });

  it("the search card's phone tip has no Enter key", () => {
    expect(by(basics, "search").phoneTip).toMatch(/tap/);
    expect(by(basics, "search").phoneTip).not.toMatch(/Enter/);
  });

  it("no card ends the tour on something switched off in the demo", () => {
    const demo = basicsSteps({ role: "owner", empty: false, basicsRole: null, demo: true });
    expect(demo.map((s) => s.key)).not.toContain("invite");
    expect(demo.at(-2)?.key).toBe("agents");
    expect(demo.at(-1)?.route).toBe("queue");
  });

  it("the AI tour's done card offers real things to try", () => {
    expect(aiSteps({ role: "owner", aiConfigured: true, aiOn: true, mcpOn: false, demo: true }).at(-1)?.tryNext?.map((t) => t.to)).toEqual(["draft", "ask", "signin"]);
    expect(aiSteps({ role: "owner", aiConfigured: true, aiOn: false, mcpOn: false }).at(-1)?.tryNext).toEqual([]);
  });

  it("Ask Coppice asks a question and its tip offers ones it can answer", () => {
    const ask = by(ai, "ask");
    expect(ask.demo).toBe("ask");
    expect(ask.tip).toContain("Who's overdue?");
    expect(ask.tip).toContain("Plan my 30 minutes");
  });

  it("every AI tour card with a control has a tip, and the wording is credits, not calls", () => {
    for (const step of ai.filter((s) => s.kind === "coach")) {
      expect(step.tip, step.key).toMatch(/\S/);
      expect(`${step.body} ${step.tip}`, step.key).not.toMatch(/\bcalls?\b/i);
    }
    expect(by(ai, "usage").body).toMatch(/credit/);
    expect(by(ai, "stats").body).toMatch(/one AI credit/);
  });

  it("an empty workspace's cards act nothing out on a page that has nothing to show", () => {
    const empty = basicsSteps({ role: "owner", empty: true, basicsRole: null });
    for (const key of ["queue", "claim", "log", "board"]) expect(by(empty, key).demo, key).toBeUndefined();
  });

  it("no card text uses an em dash or an arrow", () => {
    for (const step of [...basics, ...ai]) expect(`${step.title} ${step.body} ${step.tip ?? ""}`, step.key).not.toMatch(/[\u2014\u2190-\u21ff]/);
  });
});
