import { describe, expect, it } from "vitest";
import type { CompanyCard } from "@/lib/copilot/cards";
import { companyHeadline, listHeadline, planHeadline } from "@/lib/copilot/headline";
import { DEFAULT_FILTER } from "@/lib/copilot/intent";
import type { CopilotRow } from "@/lib/copilot/query";

// The first line of an Ask Coppice answer, written by code from what is on screen. Pure.

const row = (name: string, claim: CopilotRow["claim"]["state"], why: string | null = null): CopilotRow => ({
  id: name,
  name,
  industry: null,
  stage: "REPLIED",
  stageLabel: "Replied",
  dueLabel: "No follow-up date",
  overdue: false,
  nextFollowUpAt: null,
  lastContactedAt: null,
  claim: { state: claim, holderName: claim === "theirs" ? "Sam" : null, label: "" },
  href: "",
  next: null,
  why,
  duplicate: false,
});

const NOW = new Date("2026-12-14T15:00:00Z");

const card = (over: Partial<CompanyCard>): CompanyCard =>
  ({
    id: "c1",
    name: "Voltline Motors",
    stage: "CONTACTED",
    claim: { state: "mine", holderName: null },
    contacts: [{ name: "Dana Whitfield", title: "University Relations Lead" }],
    outreach: [],
    archived: false,
    ...over,
  }) as unknown as CompanyCard;

describe("listHeadline", () => {
  it("says what the filter found and what the rows share", () => {
    const filter = { ...DEFAULT_FILTER, stages: ["REPLIED" as const], due: "no_date" as const };
    expect(listHeadline(filter, [row("A", "free"), row("B", "expired")], 2)).toBe("2 companies replied and have no follow-up set; both are free to claim.");
  });

  it("speaks of one company in the singular and leaves out the claim tail when the filter already says it", () => {
    expect(listHeadline({ ...DEFAULT_FILTER, claim: "mine" }, [row("A", "mine")], 1)).toBe("1 company is yours.");
  });

  it("says nothing about claims when some matches are off screen", () => {
    expect(listHeadline({ ...DEFAULT_FILTER, due: "overdue" }, [row("A", "free")], 9)).toBe("9 companies are overdue.");
  });

  it("says so when nothing matches", () => {
    expect(listHeadline(DEFAULT_FILTER, [], 0)).toBe("Nothing matches that right now.");
  });
});

describe("planHeadline", () => {
  it("names where to start and why", () => {
    expect(planHeadline([row("Acme", "mine", "Yours and due"), row("B", "free"), row("C", "free")])).toBe("Start with Acme (yours and due), then work down the other 2.");
    expect(planHeadline([])).toBe("There's nothing to plan right now.");
  });
});

describe("companyHeadline", () => {
  it("suggests a follow-up from the last touch: channel, who, when and no reply", () => {
    const sentAt = "2026-11-18T15:00:00Z";
    const outreach = [{ id: "o1", sentAt, sentLabel: "Nov 18", channelLabel: "LinkedIn", by: "Taylor Brooks", viaAssistant: false, note: null, templateName: null, aiDrafted: false, gotReply: false }];
    expect(companyHeadline(card({ outreach }), NOW)).toBe(
      "The last touch was a LinkedIn message from Taylor Brooks on Nov 18, with no reply yet. A short follow-up email to Dana Whitfield that adds one new detail is a good next step. Open the company to draft it.",
    );
  });

  it("asks for a quick answer when they replied, and a first email when nobody has reached out", () => {
    const outreach = [{ id: "o1", sentAt: "2026-12-10T15:00:00Z", sentLabel: "Dec 10", channelLabel: "Email", by: "Riley", viaAssistant: false, note: null, templateName: null, aiDrafted: false, gotReply: true }];
    expect(companyHeadline(card({ stage: "REPLIED", outreach }), NOW)).toBe(
      "The last touch was an email from Riley on Dec 10, and they replied. Answer quickly and propose a concrete next step with Dana Whitfield, like a short call. Open the company to draft it.",
    );
    expect(companyHeadline(card({ claim: { state: "free", holderName: null } as CompanyCard["claim"] }), NOW)).toBe(
      "Nobody has reached out to Voltline Motors yet. Claim it, then send a first email to Dana Whitfield.",
    );
  });
});
