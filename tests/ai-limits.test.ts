import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { answerNeedMore } from "@/app/(app)/[workspaceId]/settings/actions";
import { generate, OVERFLOW_FEATURES, ROUTES } from "@/lib/ai/client";
import { needMoreState } from "@/lib/ai/need-more";
import { AI_ERROR_MESSAGES, aiGate, DAILY_DRAFTS_PER_PERSON, LIMIT_HIT_QUIET_MS, reserveAi, runAi } from "@/lib/ai/run";
import { fairShare, quotaKey, SHARE_USED } from "@/lib/ai/shared-quota";
import { dbNow } from "@/lib/claims";
import { prisma, withTenant, type Tenant } from "@/lib/db";
import { form } from "./helpers/form";
import { answer, apiError, calls, fakeGemini, quotaError } from "./helpers/gemini";
import { groqAnswer, groqError } from "./helpers/groq";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// The AI cost changes: overflow to Groq when Gemini's shared daily quota is out, a log row for
// every refusal at a limit, and the owner's answer to "Need more?". No live calls: the fake fetch
// in tests/helpers/gemini.ts answers for both providers, in call order.

const A: Tenant = { userId: "ownerA", workspaceId: "a" };
const OFFICER_A: Tenant = { userId: "officerA", workspaceId: "a" };
const B: Tenant = { userId: "ownerB", workspaceId: "b" };

const Pitch = z.object({ subject: z.string(), tone: z.enum(["direct", "warm"]), points: z.array(z.string()).min(1).max(3) });
const GOOD = { subject: "Sponsoring the spring showcase", tone: "direct", points: ["120 members"] };
const request = { feature: "DRAFT" as const, system: "You write short emails.", prompt: "Draft one.", schema: Pitch };

const turnOn = (limit = 300) => prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: true, aiMonthlyLimit: limit } });
const events = (tenant: Tenant = A) =>
  withTenant(tenant, (tx) => tx.aiLimitEvent.findMany({ orderBy: { createdAt: "asc" }, select: { userId: true, kind: true, feature: true } }));
const pastRuns = async (tenant: Tenant, count: number, feature: "DRAFT" | "CLAIM_CHECK") => {
  const createdAt = new Date((await dbNow()).getTime() - 60_000);
  await withTenant(tenant, (tx) =>
    tx.aiRun.createMany({
      data: Array.from({ length: count }, () => ({ workspaceId: tenant.workspaceId, userId: tenant.userId, feature, model: "gemini-3.6-flash", status: "SUCCEEDED" as const, latencyMs: 10, createdAt })),
    }),
  );
};

beforeEach(async () => {
  await resetAndSeed();
  await prisma.siteCounter.deleteMany();
  process.env.GEMINI_API_KEY = "test-key";
  process.env.GROQ_API_KEY = "test-groq-key";
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.AI_DAILY_CALLS_GEMINI;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
});
afterAll(() => prisma.$disconnect());

describe("overflow to Groq when Gemini's daily quota is out", () => {
  it("gives the call one try on Groq after every Gemini model in line is out for the day", async () => {
    fakeGemini(quotaError("day"), quotaError("day"), quotaError("day"), groqAnswer(GOOD));
    const result = await generate(request);
    expect(result).toMatchObject({ ok: true, data: GOOD, model: "openai/gpt-oss-120b" });
    expect(result.fellBack?.map((t) => [t.model, t.error])).toEqual([
      ["gemini-3.6-flash", "quota_exhausted"],
      ["gemini-3.8-flash", "quota_exhausted"],
      ["gemini-3.5-flash-lite", "quota_exhausted"],
    ]);
    expect(calls).toHaveLength(4);
    expect(calls[3].url).toContain("api.groq.com");
    // The same system text and prompt, and nothing else.
    expect(calls[3].body.messages).toEqual([
      { role: "system", content: request.system },
      { role: "user", content: request.prompt },
    ]);
  });

  it("also overflows when the quota ran out on one model and the rest were busy", async () => {
    const busy = () => apiError(503, "This model is currently experiencing high demand.", "UNAVAILABLE");
    fakeGemini(quotaError("day"), busy(), busy(), busy(), groqAnswer(GOOD));
    expect(await generate(request)).toMatchObject({ ok: true, model: "openai/gpt-oss-120b" });
  });

  it("does not overflow for a per-minute rate limit", async () => {
    fakeGemini(quotaError("minute"), quotaError("minute"), quotaError("minute"));
    expect(await generate(request)).toMatchObject({ ok: false, error: "rate_limited" });
    expect(calls).toHaveLength(3);
  });

  it("does not overflow without a Groq key", async () => {
    delete process.env.GROQ_API_KEY;
    fakeGemini(quotaError("day"), quotaError("day"), quotaError("day"));
    expect(await generate(request)).toMatchObject({ ok: false, error: "quota_exhausted" });
    expect(calls).toHaveLength(3);
  });

  it("does not overflow a call that asked for no fallback", async () => {
    fakeGemini(quotaError("day"));
    expect(await generate({ ...request, fallback: false })).toMatchObject({ ok: false, error: "quota_exhausted" });
    expect(calls).toHaveLength(1);
  });

  it("never overflows the long reads, and only Gemini features are on the list", async () => {
    for (const feature of ["FACT_EXTRACTION", "RESEARCH_READ", "SCOUT_READ"] as const) {
      expect(OVERFLOW_FEATURES).not.toContain(feature);
      fakeGemini(quotaError("day"), quotaError("day"));
      expect(await generate({ ...request, feature })).toMatchObject({ ok: false, error: "quota_exhausted" });
      expect(calls.every((c) => !c.url.includes("groq"))).toBe(true);
    }
    for (const feature of OVERFLOW_FEATURES) expect(ROUTES[feature].provider ?? "gemini").toBe("gemini");
  });

  it("reports Groq's own failure when the overflow try fails too", async () => {
    fakeGemini(quotaError("day"), quotaError("day"), quotaError("day"), groqError(429, "Rate limit reached on tokens per day (TPD): Limit 200000."));
    expect(await generate(request)).toMatchObject({ ok: false, error: "quota_exhausted", model: "openai/gpt-oss-120b" });
  });

  it("logs the call as answered by Groq, with the Gemini models that failed first, and counts it", async () => {
    await turnOn();
    fakeGemini(quotaError("day"), quotaError("day"), quotaError("day"), groqAnswer(GOOD));
    expect(await runAi(A, request)).toMatchObject({ ok: true, model: "openai/gpt-oss-120b" });
    const [run] = await withTenant(A, (tx) => tx.aiRun.findMany({ select: { status: true, model: true, error: true } }));
    expect(run).toMatchObject({ status: "SUCCEEDED", model: "openai/gpt-oss-120b" });
    expect(run.error).toMatch(/^fallback after gemini-3\.6-flash quota_exhausted/);
    // Someone got their answer, so no limit was hit.
    expect(await events()).toEqual([]);
  });
});

describe("the limit log (AiLimitEvent)", () => {
  it("writes one row when the workspace's limit refuses a call, and not again within the hour", async () => {
    await turnOn(2);
    await pastRuns(A, 2, "CLAIM_CHECK");
    fakeGemini();
    expect((await runAi(A, request)).ok).toBe(false);
    expect((await reserveAi(A, "DRAFT")).ok).toBe(false);
    expect((await aiGate(A, "DRAFT")).ok).toBe(false);
    expect(await events()).toEqual([{ userId: "ownerA", kind: "WORKSPACE_LIMIT", feature: "DRAFT" }]);
    // Another person, or another feature, is its own row.
    await aiGate(OFFICER_A, "DRAFT");
    await aiGate(A, "COPILOT");
    expect(await events()).toHaveLength(3);
    expect(calls).toHaveLength(0);
  });

  it("writes again once the quiet hour has passed", async () => {
    await turnOn(0);
    const old = new Date((await dbNow()).getTime() - LIMIT_HIT_QUIET_MS - 1000);
    await withTenant(A, (tx) => tx.aiLimitEvent.create({ data: { workspaceId: "a", userId: "ownerA", kind: "WORKSPACE_LIMIT", feature: "DRAFT", createdAt: old } }));
    await aiGate(A, "DRAFT");
    expect(await events()).toHaveLength(2);
  });

  it("logs a person's daily limit as PERSON_DAILY", async () => {
    await turnOn(5000);
    await pastRuns(A, DAILY_DRAFTS_PER_PERSON, "DRAFT");
    expect((await aiGate(A, "DRAFT")).ok).toBe(false);
    expect(await events()).toEqual([{ userId: "ownerA", kind: "PERSON_DAILY", feature: "DRAFT" }]);
  });

  it("logs the shared quota running out, when no model answered", async () => {
    await turnOn();
    delete process.env.GROQ_API_KEY;
    fakeGemini(quotaError("day"), quotaError("day"), quotaError("day"));
    expect(await runAi(A, request)).toEqual({ ok: false, error: AI_ERROR_MESSAGES.quota_exhausted });
    expect(await events()).toEqual([{ userId: "ownerA", kind: "PROVIDER_QUOTA", feature: "DRAFT" }]);
  });

  it("logs nothing when AI is off, when a call succeeds, or when the Monday brief holds back", async () => {
    expect((await aiGate(A, "DRAFT")).ok).toBe(false);
    await turnOn(1);
    fakeGemini(answer(JSON.stringify(GOOD)));
    expect((await runAi(A, request)).ok).toBe(true);
    process.env.GROQ_API_KEY = "test-groq-key";
    expect((await aiGate(A, "WEEKLY_BRIEF")).ok).toBe(false);
    expect(await events()).toEqual([]);
  });

  it("keeps each workspace's rows to itself, and lets the app neither change nor delete them", async () => {
    await turnOn(0);
    await aiGate(A, "DRAFT");
    expect(await events(B)).toEqual([]);
    // B cannot write a row into A's log.
    await expect(withTenant(B, (tx) => tx.aiLimitEvent.create({ data: { workspaceId: "a", userId: "ownerB", kind: "WORKSPACE_LIMIT" } }))).rejects.toThrow();
    await expect(withTenant(A, (tx) => tx.aiLimitEvent.updateMany({ data: { kind: "WOULD_PAY_YES" } }))).rejects.toThrow();
    await expect(withTenant(A, (tx) => tx.aiLimitEvent.deleteMany({}))).rejects.toThrow();
    expect(await events()).toHaveLength(1);
  });
});

describe("Need more? (an owner's answer)", () => {
  const send = (user: string, answer: string, workspaceId = "a") => asUser(user, () => answerNeedMore(null, form({ workspaceId, answer })));

  it("is offered after a limit hit, records the owner's answer and stops asking", async () => {
    await turnOn(0);
    expect(await needMoreState(A)).toEqual({ hitRecently: false, answer: null });
    await aiGate(OFFICER_A, "DRAFT");
    expect(await needMoreState(A)).toEqual({ hitRecently: true, answer: null });
    expect(await send("ownerA", "MAYBE")).toEqual({ ok: true, data: undefined });
    expect(await needMoreState(A)).toEqual({ hitRecently: true, answer: "MAYBE" });
    expect((await events()).at(-1)).toEqual({ userId: "ownerA", kind: "WOULD_PAY_MAYBE", feature: null });
  });

  it("refuses an officer, another workspace's owner and an answer that isn't one of the three", async () => {
    expect((await send("officerA", "YES")).ok).toBe(false);
    expect((await send("ownerB", "YES")).ok).toBe(false);
    expect((await send("ownerA", "ALWAYS")).ok).toBe(false);
    expect(await events()).toEqual([]);
    expect(await events(B)).toEqual([]);
  });
});

describe("the day's calls every workspace shares", () => {
  const spend = async (count: number, windowStart?: Date) => {
    const row = { count, windowStart: windowStart ?? (await dbNow()) };
    await prisma.siteCounter.upsert({ where: { key: quotaKey("gemini") }, create: { key: quotaKey("gemini"), ...row }, update: row });
  };
  const used = async (provider: "gemini" | "groq" = "gemini") => (await prisma.siteCounter.findUnique({ where: { key: quotaKey(provider) } }))?.count ?? 0;
  beforeEach(async () => {
    process.env.AI_DAILY_CALLS_GEMINI = "100";
    await turnOn();
    await prisma.workspace.update({ where: { id: "b" }, data: { aiEnabled: true, aiMonthlyLimit: 300 } });
  });

  it("counts each provider's calls from every workspace together, not the checks before them", async () => {
    await aiGate(A, "DRAFT");
    expect(await used()).toBe(0);
    for (const who of [A, B]) expect((await reserveAi(who, "DRAFT")).ok).toBe(true);
    expect((await reserveAi(A, "COPILOT")).ok).toBe(true);
    expect([await used(), await used("groq")]).toEqual([2, 1]);
  });

  it("past half, asks a workspace that had its share to wait, and lets the others on", async () => {
    await pastRuns(A, fairShare(100), "CLAIM_CHECK");
    await spend(49);
    expect((await reserveAi(A, "DRAFT")).ok).toBe(true);
    expect(await used()).toBe(50);
    expect(await aiGate(A, "DRAFT")).toEqual({ ok: false, error: SHARE_USED });
    expect(await reserveAi(A, "DRAFT")).toEqual({ ok: false, error: SHARE_USED });
    expect(await events()).toEqual([{ userId: "ownerA", kind: "PROVIDER_QUOTA", feature: "DRAFT" }]);
    expect((await reserveAi(B, "DRAFT")).ok).toBe(true);
    // The other provider has a day of its own.
    expect((await reserveAi(A, "COPILOT")).ok).toBe(true);
  });

  it("stops everyone at the day's number, and never goes past it when calls race", async () => {
    await spend(98);
    const results = await Promise.all([A, B, A, B, A].map((who) => reserveAi(who, "DRAFT")));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok)).toEqual(Array(3).fill({ ok: false, error: AI_ERROR_MESSAGES.quota_exhausted }));
    expect(await used()).toBe(100);
  });

  it("starts again the next day", async () => {
    await spend(100, new Date((await dbNow()).getTime() - 25 * 60 * 60_000));
    expect((await reserveAi(A, "DRAFT")).ok).toBe(true);
    expect(await used()).toBe(1);
  });
});
