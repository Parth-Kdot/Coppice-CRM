import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HistoryBlock } from "@/components/ledger/company/entries";

// The company page's History, rendered on the server: how a follow-up date move reads, that the
// section only appears once there is a move, and that the count and the "Showing the latest" line
// cover the moves too.

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, prefetch() {}, back() {}, forward() {} }),
}));

// Midnight in West Lafayette (EST, UTC-5) on each day, as setFollowUp stores it.
const midnight = (ymd: string) => new Date(`${ymd}T05:00:00Z`);
const move = (id: string, fromAt: string | null, toAt: string | null, over: { via?: "APP" | "ASSISTANT"; name?: string; at?: string } = {}) => ({
  id,
  fromAt: fromAt ? midnight(fromAt) : null,
  toAt: toAt ? midnight(toAt) : null,
  changedAt: new Date(over.at ?? "2026-11-20T15:00:00Z"),
  via: over.via ?? ("APP" as const),
  changedBy: { name: over.name ?? "Dana" },
});
const stageMove = { id: "s1", fromStage: "NOT_CONTACTED" as const, toStage: "CONTACTED" as const, changedAt: new Date("2026-11-18T15:00:00Z"), via: "APP" as const, changedBy: { name: "Dana" } };

const render = (followUps: ReturnType<typeof move>[], total = followUps.length, changes = [stageMove]) =>
  renderToStaticMarkup(
    createElement(HistoryBlock, {
      changes,
      total: changes.length,
      thisYear: 2026,
      olderHref: "/a/companies/co?history=all#history",
      followUps: { list: followUps, total },
      defaultOpen: true,
    }),
  );
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("follow-up date moves in History", () => {
  it("says who moved it, to what and from what", () => {
    expect(text(render([move("f1", "2026-11-30", "2026-12-04")]))).toContain("Dana moved the follow-up to Dec 4 (was Nov 30)");
  });

  it("says 'set the follow-up' when there was no date before", () => {
    expect(text(render([move("f1", null, "2026-12-04")]))).toContain("Dana set the follow-up to Dec 4");
  });

  it("says when the date was taken off", () => {
    expect(text(render([move("f1", "2026-12-04", null)]))).toContain("Dana removed the follow-up (was Dec 4)");
  });

  it("marks an assistant's move", () => {
    const html = render([move("f1", "2026-11-30", "2026-12-04", { via: "ASSISTANT" })]);
    expect(html).toContain('<span class="lg-via">via agent</span>');
  });

  it("adds the year to a date in another year", () => {
    expect(text(render([move("f1", "2026-12-20", "2027-01-08")]))).toContain("moved the follow-up to Jan 8, 2027 (was Dec 20)");
  });

  it("shows no follow-up section at all when the date was never moved", () => {
    const html = render([]);
    expect(html).not.toContain("Follow-up date changes");
    expect(html).not.toContain("follow-up to");
  });

  it("counts the moves in History's count, and says when only the latest are shown", () => {
    const html = render([move("f2", "2026-12-01", "2026-12-04"), move("f1", null, "2026-12-01")], 75);
    expect(html).toContain("Follow-up date changes");
    expect(text(html)).toContain("Showing the latest 2 of 75.");
    // 1 stage move plus 75 follow-up moves.
    expect(text(html)).toMatch(/Stage and follow-up changes\s*76/);
  });

  it("never writes a style attribute (strict CSP)", () => {
    expect(render([move("f1", "2026-11-30", "2026-12-04")])).not.toMatch(/style=/);
  });
});
