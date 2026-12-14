import { beforeEach, describe, expect, it } from "vitest";
import { aiBreakdown, aiUsage, aiUsageDetail } from "@/lib/ai/run";
import { AiFeature } from "@/generated/prisma/enums";
import { breakdownAiUsage, describeAiFailures, describeAiUsage, GROUPED_FEATURES } from "@/lib/ai/usage";
import { dbNow } from "@/lib/claims";
import { withTenant, type Tenant } from "@/lib/db";
import { resetAndSeed } from "./helpers/seed";

const A: Tenant = { userId: "ownerA", workspaceId: "a" };
const OFFICER_A: Tenant = { userId: "officerA", workspaceId: "a" };
const B: Tenant = { userId: "ownerB", workspaceId: "b" };

describe("breakdownAiUsage (pure)", () => {
  it("groups Smart import's three features and orders lines", () => {
    const b = breakdownAiUsage([
      { feature: "CLAIM_CHECK", status: "SUCCEEDED", count: 4 },
      { feature: "DRAFT", status: "SUCCEEDED", count: 4 },
      { feature: "IMPORT_MAPPING", status: "SUCCEEDED", count: 1 },
      { feature: "IMPORT_LOOKALIKES", status: "SUCCEEDED", count: 1 },
      { feature: "IMPORT_ROWS", status: "FAILED", count: 1 },
      { feature: "FACT_EXTRACTION", status: "SUCCEEDED", count: 2 },
    ]);
    expect(describeAiUsage(b)).toBe("4 draft credits, 4 fact checks, 3 Smart import credits, 2 fact sheet reads.");
    expect(b.total).toBe(13);
    expect(b.failed).toBe(1);
  });

  it("uses singular labels, skips features with no calls, and sums statuses", () => {
    const b = breakdownAiUsage([
      { feature: "DRAFT", status: "SUCCEEDED", count: 1 },
      { feature: "DRAFT", status: "FAILED", count: 1 },
      { feature: "FACT_EXTRACTION", status: "SUCCEEDED", count: 1 },
    ]);
    expect(describeAiUsage(b)).toBe("2 draft credits, 1 fact sheet read.");
    expect(b.parts.map((p) => p.count)).toEqual([2, 1]);
  });

  it("is empty with no runs, and words failures only when there are some", () => {
    expect(describeAiUsage(breakdownAiUsage([]))).toBe("");
    expect(describeAiFailures(0)).toBe("");
    expect(describeAiFailures(2)).toBe("2 of them came back with answers Coppice couldn't use, which still count.");
    expect(describeAiFailures(1)).toBe("1 of them came back with an answer Coppice couldn't use, which still counts.");
  });
});

describe("breakdownAiUsage covers every feature", () => {
  it("names research briefs' two calls as one line", () => {
    const b = breakdownAiUsage([
      { feature: "DRAFT", status: "SUCCEEDED", count: 83 },
      { feature: "CLAIM_CHECK", status: "SUCCEEDED", count: 27 },
      { feature: "FACT_EXTRACTION", status: "SUCCEEDED", count: 19 },
      { feature: "RESEARCH_READ", status: "SUCCEEDED", count: 1 },
      { feature: "RESEARCH_BRIEF", status: "FAILED", count: 1 },
    ]);
    expect(describeAiUsage(b)).toBe("83 draft credits, 27 fact checks, 19 fact sheet reads, 2 research brief credits.");
    expect(b.total).toBe(131);
  });

  it("counts the Monday brief as an Ask Coppice call", () => {
    const b = breakdownAiUsage([
      { feature: "COPILOT", status: "SUCCEEDED", count: 6 },
      { feature: "WEEKLY_BRIEF", status: "SUCCEEDED", count: 1 },
    ]);
    expect(b.parts).toEqual([{ key: "ask-coppice", label: "7 Ask Coppice credits", count: 7 }]);
  });

  it("every AiFeature is in exactly one group", () => {
    const all = Object.values(AiFeature);
    expect([...GROUPED_FEATURES].sort()).toEqual([...all].sort());
    expect(new Set(GROUPED_FEATURES).size).toBe(GROUPED_FEATURES.length);
  });

  it("the parts always add up to the total, whatever mix of features and statuses", () => {
    const statuses = ["SUCCEEDED", "FAILED", "RUNNING"] as const;
    const rows = Object.values(AiFeature).flatMap((feature, i) => statuses.map((status, j) => ({ feature, status, count: i + j + 1 })));
    const b = breakdownAiUsage(rows);
    expect(b.parts.reduce((sum, p) => sum + p.count, 0)).toBe(b.total);
    expect(b.total).toBe(rows.reduce((sum, r) => sum + r.count, 0));
    // A feature added later, before it has a group, is still counted.
    const later = breakdownAiUsage([{ feature: "SOMETHING_NEW" as AiFeature, status: "SUCCEEDED", count: 3 }]);
    expect(later.parts).toEqual([{ key: "other", label: "3 other AI credits", count: 3 }]);
  });
});

describe("aiBreakdown (database)", () => {
  beforeEach(resetAndSeed);

  async function add(t: Tenant, feature: "DRAFT" | "CLAIM_CHECK" | "IMPORT_ROWS", status: "SUCCEEDED" | "FAILED", count: number, ageDays = 0) {
    const at = new Date((await dbNow()).getTime() - ageDays * 24 * 60 * 60 * 1000);
    await withTenant(t, (tx) =>
      tx.aiRun.createMany({
        data: Array.from({ length: count }, () => ({
          workspaceId: t.workspaceId,
          userId: t.userId,
          feature,
          model: "m",
          status,
          latencyMs: 1,
          createdAt: at,
        })),
      }),
    );
  }

  it("counts every member and failed calls, within 30 days, for this workspace only", async () => {
    await add(A, "DRAFT", "SUCCEEDED", 2);
    await add(OFFICER_A, "DRAFT", "FAILED", 1);
    await add(A, "CLAIM_CHECK", "SUCCEEDED", 3);
    await add(A, "IMPORT_ROWS", "SUCCEEDED", 1);
    await add(A, "DRAFT", "SUCCEEDED", 5, 31);
    await add(B, "DRAFT", "SUCCEEDED", 9);
    const b = await aiBreakdown(A);
    expect(describeAiUsage(b)).toBe("3 draft credits, 3 fact checks, 1 Smart import credit.");
    expect(b.failed).toBe(1);
    expect(describeAiUsage(await aiBreakdown(B))).toBe("9 draft credits.");
    // Settings' count is the breakdown's total: the same number aiUsage counts.
    const detail = await aiUsageDetail(A);
    expect(detail.used).toBe(7);
    expect(detail.used).toBe((await aiUsage(A)).used);
    expect(detail.breakdown.parts.map((p) => p.count)).toEqual([3, 3, 1]);
  });
});
