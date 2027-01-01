import type { z } from "zod";
import type { AiFeature, AiLimitEventKind } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { generate, isConfigured, providerOf, ROUTES, type AiErrorCode, type FailedTry, type GenerateRequest } from "@/lib/ai/client";
import { dbNow } from "@/lib/claims";
import { DAY_MS } from "@/lib/dates";
import { advisoryXactLock, withTenant, type Tenant } from "@/lib/db";
import { breakdownAiUsage, type AiBreakdown } from "@/lib/ai/usage";
import { AI_OFF_MESSAGE, creditsUsedUp } from "@/lib/ai/messages";
import { returnSharedCall, sharedRefusal, takeSharedCall } from "@/lib/ai/shared-quota";
import { SCOUT_RUNS_PER_DAY } from "@/lib/limits";
import type { ActionResult } from "@/lib/validation";
import { CONTACT_EMAIL } from "@/lib/contact";
import { workspaceRow } from "@/lib/workspaces";
import { isDemoWorkspace } from "@/lib/demo/create";
import { DEMO_AI_MESSAGE, hasStaticScript, scriptedPause, SCRIPTED_MODEL, scriptedReply } from "@/lib/demo/scripted-ai";

// Every AI call in the app goes through runAi(). In order, it:
// 1. refuses if the server has no API key for the feature's provider, or the workspace has AI
//    switched off;
// 2. refuses if the workspace used its limit of AI calls in the last 30 days, or (for drafts and
//    research briefs) this person made too many in the last 24 hours, so a free-tier quota is
//    shared fairly;
//    The day's calls on the provider's key are also shared between workspaces (lib/ai/shared-quota.ts);
// 3. reserves the call: steps 1-2 and writing the AiRun row as RUNNING happen in one transaction
//    that first takes the workspace's advisory lock, so calls made at the same moment are counted
//    one after another and can't all pass a limit (reserveAi);
// 4. calls the model (lib/ai/client.ts), outside any database transaction;
// 5. updates the row: the model that answered, tokens, time, and SUCCEEDED or FAILED with a short
//    error code (a SUCCEEDED call a fallback model answered notes the models that failed first). A
//    reply the caller's own checks reject (drafts that broke the rules) is FAILED too, so the log
//    never counts an unusable answer as a success.
// Callers check membership first, as every server action does.

export const AI_WINDOW_DAYS = 30;
export const DAILY_DRAFTS_PER_PERSON = 40;
// Research briefs (lib/research/brief.ts) fetch pages and make two AI calls each, so fewer.
export const DAILY_BRIEFS_PER_PERSON = 10;
// Ask Coppice (lib/copilot): one call per typed question. Starter chips, chip edits and "Show again"
// make no call, so they never count.
export const DAILY_COPILOT_PER_PERSON = 50;
// Ask the Archive (lib/capsule/archive.ts) makes one call per question that has a match.
export const DAILY_ARCHIVE_QUESTIONS_PER_PERSON = 30;
// Prospect Scout (lib/research/scout.ts) fetches up to four outside pages and makes one call per
// run, and only owners start runs. Kept in lib/limits for the page's "runs left today".
export const DAILY_SCOUT_RUNS_PER_PERSON = SCOUT_RUNS_PER_DAY;

// The rest of the features, per person per 24 hours, so one account (or a script) can't spend a
// workspace's whole allowance in a day. Smart import reads free-text cells 15 rows to a call, so one
// 300-row file takes 20 IMPORT_ROWS calls; its cap leaves room for three such files. A Time Capsule
// report reads its first 60 companies four to a call (15 calls).
export const DAILY_FEATURE_CAPS: Partial<Record<AiFeature, { limit: number; what: string }>> = {
  CLAIM_CHECK: { limit: 100, what: "claim checks" },
  TEMPLATE_LAB: { limit: 20, what: "Template Lab runs" },
  FACT_EXTRACTION: { limit: 20, what: "fact sheet reads" },
  IMPORT_MAPPING: { limit: 20, what: "Smart import column suggestions" },
  IMPORT_LOOKALIKES: { limit: 20, what: "Smart import look-alike checks" },
  IMPORT_ROWS: { limit: 60, what: "Smart import reads" },
  SCORECARD_EXPLAIN: { limit: 20, what: "stats explanations" },
  RESEARCH_BRIEF: { limit: 20, what: "research brief write-ups" },
  CAPSULE_CARDS: { limit: 20, what: "Time Capsule card reads" },
};

// The Monday brief (lib/weekly-brief) writes itself when someone opens the queue, so nobody asked
// for it: it is skipped unless more than this many of the workspace's calls are left, and it never
// takes the last ones a person would want for a draft. No per-person cap (one call a week).
export const WEEKLY_BRIEF_MIN_LEFT = 20;


// A failed call's code in AiRun: the client's codes, plus a reply the caller's checks refused.
export type AiRunError = AiErrorCode | "broke_rules";

// The failures only the people running Coppice can fix say how to reach them.
const TELL_US = `If it keeps happening, write to ${CONTACT_EMAIL}.`;

// What people see when a call fails. Never the model's raw error.
export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  not_configured: "AI isn't available right now.",
  bad_key: `The AI service turned Coppice away. ${TELL_US}`,
  rate_limited: "The AI is busy right now. Try again in a minute.",
  quota_exhausted: "Today's free AI quota is used up. It resets tomorrow; everything else still works.",
  timeout: "The AI took too long to answer. Try again.",
  // Features with something the person can change say so through runAi's `messages` (drafts: the note).
  blocked: "The AI declined to answer this request. Try again later.",
  truncated: "The AI's answer was cut off. Try again.",
  invalid_output: "The AI sent back something unusable. Try again.",
  rejected: `The AI service refused this request. ${TELL_US}`,
  unavailable: "The AI service isn't responding. Try again in a few minutes.",
};
const BROKE_RULES = "The AI's answer didn't pass Coppice's checks. Try again.";

// The failures that can clear on their own, so trying again (Smart import's Continue) makes sense.
// A bad key, a refused request or a limit won't change by waiting.
const RETRYABLE: AiRunError[] = ["rate_limited", "timeout", "unavailable", "truncated", "invalid_output", "broke_rules"];
export const isRetryableAiError = (message: string) => RETRYABLE.some((code) => (code === "broke_rules" ? BROKE_RULES : AI_ERROR_MESSAGES[code]) === message);

// What counts toward the workspace's 30-day limit and each person's daily limits: only calls that
// reached the model. A call "reached the model" when the AI service took the request and a model
// worked on it, whatever we then thought of the answer:
// - SUCCEEDED counts (a fallback model answering included);
// - FAILED with "broke_rules" (our own checks refused the reply), "invalid_output" (the reply wasn't
//   the asked shape), "truncated" (the reply hit the token cap) or "blocked" (the model's safety
//   filter declined) counts, because a model read the prompt and wrote or refused something
//   (except a Draft click with nothing usable in it, see notThrownAway);
// - RUNNING counts, so a reservation in flight still holds its place and calls made at the same
//   moment can't race past a limit (reserveAi). Once it ends, it is judged again by how it ended;
// - FAILED with a code in NOT_REACHED doesn't count: the request never got a model's answer (no
//   key, a rejected key, a 429 rate limit or used-up daily quota, a timeout, a connection failure
//   or provider error, or a request the service refused before any model saw it).
// Calls refused before reserving (AI off, no key, a limit) never write a row, so they never count.
// A FAILED row always keeps its bare code in the error column (finish), which is what this reads.
export const NOT_REACHED: AiErrorCode[] = ["not_configured", "bad_key", "rate_limited", "quota_exhausted", "timeout", "unavailable", "rejected"];
// A FAILED row with no code at all (never written by finish) is counted, to be safe.
export const reachedModel: Prisma.AiRunWhereInput = { OR: [{ status: { not: "FAILED" } }, { error: null }, { error: { notIn: NOT_REACHED } }] };
// Whether a finished call reached the model, from its code (null when it succeeded).
export const didReachModel = (error: AiRunError | null): boolean => error === null || !(NOT_REACHED as AiRunError[]).includes(error);
// A Draft click whose drafts all broke the rules gives the person nothing, so it costs no credit and
// none of their daily drafts. The day's shared quota (lib/ai/shared-quota.ts) still counts it.
const notThrownAway: Prisma.AiRunWhereInput = { OR: [{ feature: { not: "DRAFT" } }, { error: null }, { error: { not: "broke_rules" } }] };
export const DAILY_THROWN_AWAY_DRAFTS = 10;
// The workspace's calls that count toward its limit, since a time.
export const countedSince = (workspaceId: string, since: Date): Prisma.AiRunWhereInput => ({ workspaceId, createdAt: { gte: since }, AND: [reachedModel, notThrownAway] });

export type AiUsage = { enabled: boolean; limit: number; used: number };

// The workspace's switch, limit, and AI calls in the last 30 days (for Settings).
export async function aiUsage(tenant: Tenant): Promise<AiUsage> {
  const workspace = await workspaceRow(tenant.workspaceId);
  const since = new Date((await dbNow()).getTime() - AI_WINDOW_DAYS * DAY_MS);
  const used = await withTenant(tenant, (tx) => tx.aiRun.count({ where: countedSince(tenant.workspaceId, since) }));
  return { enabled: workspace.aiEnabled, limit: workspace.aiMonthlyLimit, used };
}

// What the same 30-day count is made of, by feature. One grouped query, scoped to the workspace,
// counting only calls that reached the model (reachedModel): an unusable reply is in it, a call
// that never got an answer isn't.
export async function aiBreakdown(tenant: Tenant): Promise<AiBreakdown> {
  const since = new Date((await dbNow()).getTime() - AI_WINDOW_DAYS * DAY_MS);
  const groups = await withTenant(tenant, (tx) =>
    tx.aiRun.groupBy({
      by: ["feature", "status"],
      where: countedSince(tenant.workspaceId, since),
      _count: { _all: true },
    }),
  );
  return breakdownAiUsage(groups.map((g) => ({ feature: g.feature, status: g.status, count: g._count._all })));
}

// For Settings: the switch, the limit, and the 30-day count with what it is made of. The count is
// the breakdown's total, so the two numbers come from one query and can never disagree.
export async function aiUsageDetail(tenant: Tenant): Promise<AiUsage & { breakdown: AiBreakdown }> {
  const [workspace, breakdown] = await Promise.all([
    workspaceRow(tenant.workspaceId),
    aiBreakdown(tenant),
  ]);
  return { enabled: workspace.aiEnabled, limit: workspace.aiMonthlyLimit, used: breakdown.total, breakdown };
}

// Groq is only used by Smart import, which says what still works without it.
export const GROQ_NOT_CONFIGURED = "Smart import isn't available right now. The normal import below still works.";
// The same for the Time Capsule's two features, which also use Groq.
export const CAPSULE_NOT_CONFIGURED = "The Time Capsule's AI isn't available right now. Cards without AI, the recap and the playbook still work.";
export { AI_OFF_MESSAGE };

function configProblem(feature: AiFeature): string | null {
  if (providerOf(feature) === "groq") {
    if (isConfigured("groq")) return null;
    return feature === "CAPSULE_CARDS" || feature === "ARCHIVE_ASK" ? CAPSULE_NOT_CONFIGURED : GROQ_NOT_CONFIGURED;
  }
  return isConfigured() ? null : AI_ERROR_MESSAGES.not_configured;
}

// Whether this person may make an AI call for this feature right now (steps 1 and 2 above), as
// the reason it may not, or null. Runs inside a transaction: reserveAi's, under the workspace lock.
async function gateIn(tx: Prisma.TransactionClient, tenant: Tenant, feature: AiFeature, now: Date, { demo = false } = {}): Promise<string | null> {
  const refusal = (await refusalIn(tx, tenant, feature, now)) ?? (demo ? null : await sharedQuotaIn(tx, tenant, feature, now));
  if (!refusal) return null;
  if (refusal.hit) await noteLimitHit(tx, tenant, refusal.hit, feature, now);
  return refusal.message;
}

// The quota every workspace shares (lib/ai/shared-quota.ts). The Monday brief writes itself, so its
// refusal is not a person running out.
async function sharedQuotaIn(tx: Prisma.TransactionClient, tenant: Tenant, feature: AiFeature, now: Date): Promise<Refusal | null> {
  const message = await sharedRefusal(tx, tenant.workspaceId, feature, now, AI_ERROR_MESSAGES.quota_exhausted);
  return message === null ? null : { message, hit: feature === "WEEKLY_BRIEF" ? null : "PROVIDER_QUOTA" };
}

// At most one row an hour for the same person, limit and feature, so someone pressing a refused
// button again and again (or a script doing it) can't fill the log.
export const LIMIT_HIT_QUIET_MS = 60 * 60 * 1000;

// Writes a limit hit to the log (AiLimitEvent). Which limit, which feature, who and when: never the
// prompt or anything typed.
async function noteLimitHit(tx: Prisma.TransactionClient, tenant: Tenant, kind: AiLimitEventKind, feature: AiFeature, now: Date): Promise<void> {
  const mine = { workspaceId: tenant.workspaceId, userId: tenant.userId, kind, feature };
  const recent = await tx.aiLimitEvent.findFirst({ where: { ...mine, createdAt: { gte: new Date(now.getTime() - LIMIT_HIT_QUIET_MS) } }, select: { id: true } });
  if (!recent) await tx.aiLimitEvent.create({ data: { ...mine, createdAt: now } });
}

type Refusal = { message: string; hit: AiLimitEventKind | null };

// The reason, and which limit it was when it was one. AI being off is no limit, and the Monday
// brief holding back is nobody's request, so neither is logged.
async function refusalIn(tx: Prisma.TransactionClient, tenant: Tenant, feature: AiFeature, now: Date): Promise<Refusal | null> {
  const daily = (message: string): Refusal => ({ message, hit: "PERSON_DAILY" });
  const workspace = await tx.workspace.findUniqueOrThrow({ where: { id: tenant.workspaceId }, select: { aiEnabled: true, aiMonthlyLimit: true } });
  if (!workspace.aiEnabled) return { message: AI_OFF_MESSAGE, hit: null };
  const used = await tx.aiRun.count({ where: countedSince(tenant.workspaceId, new Date(now.getTime() - AI_WINDOW_DAYS * DAY_MS)) });
  if (used >= workspace.aiMonthlyLimit) {
    const message = creditsUsedUp(used, workspace.aiMonthlyLimit);
    // The Monday brief writes itself, so its refusal is not a person running out.
    return { message, hit: feature === "WEEKLY_BRIEF" ? null : "WORKSPACE_LIMIT" };
  }
  if (feature === "WEEKLY_BRIEF" && used >= workspace.aiMonthlyLimit - WEEKLY_BRIEF_MIN_LEFT) {
    return { message: `The Monday brief waits until more than ${WEEKLY_BRIEF_MIN_LEFT} of this workspace's AI credits are left.`, hit: null };
  }
  const since = new Date(now.getTime() - DAY_MS);
  const mine = { workspaceId: tenant.workspaceId, userId: tenant.userId, createdAt: { gte: since } };
  if (feature === "DRAFT") {
    if ((await tx.aiRun.count({ where: { ...mine, feature: "DRAFT", AND: [reachedModel, notThrownAway] } })) >= DAILY_DRAFTS_PER_PERSON) {
      return daily(`You've made ${DAILY_DRAFTS_PER_PERSON} drafts in the last 24 hours. Try again tomorrow.`);
    }
    // Thrown-away drafts are free, but each was a real call, and a note can be written to cause them.
    if ((await tx.aiRun.count({ where: { ...mine, feature: "DRAFT", status: "FAILED", error: "broke_rules" } })) >= DAILY_THROWN_AWAY_DRAFTS) {
      return daily(`${DAILY_THROWN_AWAY_DRAFTS} of your drafts broke the drafting rules in the last 24 hours. Try again tomorrow with a different note or template.`);
    }
  }
  // A brief starts with its RESEARCH_READ call, so those count briefs. requestBrief
  // (lib/research/brief.ts) also counts every brief row, written as RUNNING before any page is
  // fetched, which includes ones that made no call or failed.
  if (feature === "RESEARCH_READ") {
    if ((await tx.aiRun.count({ where: { ...mine, feature: "RESEARCH_READ", ...reachedModel } })) >= DAILY_BRIEFS_PER_PERSON) {
      return daily(`You've asked for ${DAILY_BRIEFS_PER_PERSON} research briefs in the last 24 hours. Try again tomorrow.`);
    }
  }
  // Counted like drafts: a call that never reached the model (a rate limit, a timeout) doesn't count.
  if (feature === "COPILOT") {
    if ((await tx.aiRun.count({ where: { ...mine, feature: "COPILOT", ...reachedModel } })) >= DAILY_COPILOT_PER_PERSON) {
      return daily(`You've asked Coppice ${DAILY_COPILOT_PER_PERSON} questions in the last 24 hours. Try again tomorrow.`);
    }
  }
  // Questions to the archive, per person. A call that never reached the model doesn't count.
  if (feature === "ARCHIVE_ASK") {
    if ((await tx.aiRun.count({ where: { ...mine, feature: "ARCHIVE_ASK", ...reachedModel } })) >= DAILY_ARCHIVE_QUESTIONS_PER_PERSON) {
      return daily(`You've asked ${DAILY_ARCHIVE_QUESTIONS_PER_PERSON} questions in the last 24 hours. Try again tomorrow.`);
    }
  }
  // A run makes one SCOUT_READ call, so the ones that reached the model count runs. startScout
  // (lib/research/scout.ts) counts its own run rows the same way: a run that read no page, or whose
  // call never reached the model, doesn't use up one of the day's runs.
  if (feature === "SCOUT_READ") {
    if ((await tx.aiRun.count({ where: { ...mine, feature: "SCOUT_READ", ...reachedModel } })) >= DAILY_SCOUT_RUNS_PER_PERSON) {
      return daily(`You've run Prospect Scout ${DAILY_SCOUT_RUNS_PER_PERSON} times in the last 24 hours. Try again tomorrow.`);
    }
  }
  // Counted like drafts: a call that never reached the model doesn't count.
  const cap = DAILY_FEATURE_CAPS[feature];
  if (cap) {
    if ((await tx.aiRun.count({ where: { ...mine, feature, ...reachedModel } })) >= cap.limit) {
      return daily(`You've used ${cap.limit} ${cap.what} in the last 24 hours. Try again tomorrow.`);
    }
  }
  return null;
}

// How a call site tells the gate it has a demo reply of its own: it passes `demo` to runAi
// (RunOptions), built from the call's own inputs, so the try-it workspace can answer it.
export type GateOptions = { scripted?: boolean };

// Whether the try-it workspace can answer this feature without a model: the call site has its own
// scripted reply, or lib/demo/scripted-ai.ts has a fixed one.
const demoAnswers = (feature: AiFeature, options: GateOptions) => options.scripted === true || hasStaticScript(feature);

// The check alone, for a feature that wants to refuse early, before work that makes no AI call
// (Smart import's session, a brief's page fetches). It reserves nothing: runAi checks again.
export async function aiGate(tenant: Tenant, feature: AiFeature, options: GateOptions = {}): Promise<ActionResult> {
  // The try-it workspace never reaches a model: a feature it can't answer stops here, before any
  // page fetch or upload work it would do first.
  if (await isDemoWorkspace(tenant.workspaceId)) {
    return demoAnswers(feature, options) ? { ok: true, data: undefined } : { ok: false, error: DEMO_AI_MESSAGE };
  }
  const config = configProblem(feature);
  if (config) return { ok: false, error: config };
  const now = await dbNow();
  const refused = await withTenant(tenant, (tx) => gateIn(tx, tenant, feature, now));
  return refused ? { ok: false, error: refused } : { ok: true, data: undefined };
}

// A call that passed the gate and is counted (as RUNNING) until it is finished or released.
export type AiReservation = { id: string; feature: AiFeature };

// Steps 1-3: checks the gate and writes the call as RUNNING in one transaction holding the
// workspace's advisory lock, so parallel calls are counted one after another. A feature that has
// a side effect before its AI call (the drafter claims the company) reserves first, then passes
// the reservation to runAi, and releases it if the side effect is refused.
export async function reserveAi(tenant: Tenant, feature: AiFeature, options: GateOptions = {}): Promise<ActionResult<AiReservation>> {
  const demo = await isDemoWorkspace(tenant.workspaceId);
  if (demo && !demoAnswers(feature, options)) return { ok: false, error: DEMO_AI_MESSAGE };
  const config = demo ? null : configProblem(feature);
  if (config) return { ok: false, error: config };
  const now = await dbNow();
  return withTenant(tenant, async (tx): Promise<ActionResult<AiReservation>> => {
    await advisoryXactLock(tx, `ai:${tenant.workspaceId}`);
    const refused = await gateIn(tx, tenant, feature, now, { demo });
    if (refused) return { ok: false, error: refused };
    // Last before the write, so the site's one counter row is held only for a moment.
    if (!demo && !(await takeSharedCall(tx, feature, now))) return { ok: false, error: AI_ERROR_MESSAGES.quota_exhausted };
    const run = await tx.aiRun.create({
      data: { workspaceId: tenant.workspaceId, userId: tenant.userId, feature, model: ROUTES[feature].model, status: "RUNNING", latencyMs: 0 },
      select: { id: true },
    });
    return { ok: true, data: { id: run.id, feature } };
  });
}

// A reserved call that won't be made after all (the drafter lost the claim): no model was asked,
// so it doesn't count, here or toward the site's day.
export async function releaseAi(tenant: Tenant, reservation: AiReservation): Promise<void> {
  const demo = await isDemoWorkspace(tenant.workspaceId);
  const now = await dbNow();
  await withTenant(tenant, async (tx) => {
    const { count } = await tx.aiRun.deleteMany({ where: { id: reservation.id, workspaceId: tenant.workspaceId, status: "RUNNING" } });
    if (count > 0 && !demo) await returnSharedCall(tx, reservation.feature, now);
  });
}

// This person's drafts in the last 24 hours, as the daily limit counts them (for the Draft panel).
export async function draftsToday(tenant: Tenant): Promise<number> {
  const since = new Date((await dbNow()).getTime() - DAY_MS);
  return withTenant(tenant, (tx) =>
    tx.aiRun.count({ where: { workspaceId: tenant.workspaceId, userId: tenant.userId, feature: "DRAFT", createdAt: { gte: since }, AND: [reachedModel, notThrownAway] } }),
  );
}

// This person's Ask Coppice questions in the last 24 hours, as the daily limit counts them.
export async function copilotToday(tenant: Tenant): Promise<number> {
  const since = new Date((await dbNow()).getTime() - DAY_MS);
  return withTenant(tenant, (tx) =>
    tx.aiRun.count({ where: { workspaceId: tenant.workspaceId, userId: tenant.userId, feature: "COPILOT", createdAt: { gte: since }, ...reachedModel } }),
  );
}

// The model's checked reply, and which model gave it (a fallback model can answer).
export type AiResult<T> = { ok: true; data: T; model: string } | { ok: false; error: string };

export type RunOptions<T> = {
  // Already reserved with reserveAi (the drafter); otherwise runAi reserves.
  reservation?: AiReservation;
  // The caller's own check of a reply that passed the schema: null to accept it, or the code it is
  // logged FAILED with (and the message shown).
  accept?: (data: T) => AiRunError | null;
  // What this feature tells people instead of the default message for a code.
  messages?: Partial<Record<AiRunError, string>>;
  // The try-it workspace's reply (lib/demo), built from this call's own inputs so it can name the
  // real companies, facts and rows in the prompt. Only called there, never with a real workspace,
  // and checked by the schema and `accept` like a model's reply. A call site that passes one also
  // passes { scripted: true } to aiGate and reserveAi.
  demo?: () => unknown;
};

export async function runAi<S extends z.ZodType>(
  tenant: Tenant,
  request: GenerateRequest<S>,
  options: RunOptions<z.output<S>> = {},
): Promise<AiResult<z.output<S>>> {
  return (await runAiReached(tenant, request, options)).result;
}

// runAi, plus whether the call reached the model (didReachModel) and which model it reached, for a
// feature that keeps its own count of runs (Prospect Scout) and must count them the same way.
export async function runAiReached<S extends z.ZodType>(
  tenant: Tenant,
  request: GenerateRequest<S>,
  options: RunOptions<z.output<S>> = {},
): Promise<{ result: AiResult<z.output<S>>; reachedModel: string | null }> {
  const demo = await isDemoWorkspace(tenant.workspaceId);
  let reservation = options.reservation;
  if (!reservation) {
    const reserved = await reserveAi(tenant, request.feature, { scripted: options.demo !== undefined });
    if (!reserved.ok) return { result: reserved, reachedModel: null };
    reservation = reserved.data;
  }
  // Counted like a real call, so the credits on screen move by what the page says a click uses.
  if (demo) return { result: await runScripted(tenant, request, reservation, options), reachedModel: null };

  const started = performance.now();
  let result: Awaited<ReturnType<typeof generate<S>>>;
  try {
    result = await generate(request);
  } catch (e) {
    // Never left RUNNING by a crash in the call itself.
    await finish(tenant, reservation.id, { model: ROUTES[request.feature].model, error: "unavailable", usage: null, latencyMs: Math.round(performance.now() - started) });
    throw e;
  }
  const latencyMs = Math.round(performance.now() - started);
  const error: AiRunError | null = result.ok ? (options.accept?.(result.data) ?? null) : result.error;
  await finish(tenant, reservation.id, { model: result.model, error, usage: result.usage, latencyMs, fellBack: result.fellBack });
  // The shared free quota ran out on every model tried, so this person was turned away by a limit.
  if (error === "quota_exhausted") {
    const now = await dbNow();
    await withTenant(tenant, (tx) => noteLimitHit(tx, tenant, "PROVIDER_QUOTA", request.feature, now));
  }

  const reached = didReachModel(error) ? result.model : null;
  if (error === null && result.ok) return { result: { ok: true, data: result.data, model: result.model }, reachedModel: reached };
  const code = error ?? "invalid_output";
  return { result: { ok: false, error: options.messages?.[code] ?? (code === "broke_rules" ? BROKE_RULES : AI_ERROR_MESSAGES[code]) }, reachedModel: reached };
}

// The try-it workspace (lib/demo): no model is called and nothing leaves the server. The feature's
// scripted reply goes through the request's schema and the caller's own checks, like a real one.
// The reservation is closed so it never stays RUNNING.
async function runScripted<S extends z.ZodType>(tenant: Tenant, request: GenerateRequest<S>, reservation: AiReservation, options: RunOptions<z.output<S>>): Promise<AiResult<z.output<S>>> {
  const started = performance.now();
  const reply = options.demo ? options.demo() : scriptedReply(request.feature);
  // A short pause, so the screen's loading state shows as it would with a real call.
  if (reply !== undefined) await scriptedPause();
  const parsed = request.schema.safeParse(reply);
  const error: AiRunError | null = parsed.success ? (options.accept?.(parsed.data) ?? null) : "invalid_output";
  if (reply === undefined || !parsed.success || error) console.warn(`demo: no usable scripted reply for ${request.feature}`);
  await finish(tenant, reservation.id, { model: SCRIPTED_MODEL, error, usage: null, latencyMs: Math.round(performance.now() - started) });
  if (parsed.success && error === null) return { ok: true, data: parsed.data, model: SCRIPTED_MODEL };
  return { ok: false, error: DEMO_AI_MESSAGE };
}

type Finished = {
  model: string;
  error: AiRunError | null;
  usage: { promptTokens: number | null; outputTokens: number | null; thinkingTokens: number | null } | null;
  latencyMs: number;
  fellBack?: FailedTry[];
};

// A call that a fallback model answered keeps, in its error column, which models failed first, how
// and after how long ("fallback after gemini-3.6-flash timeout 20004ms"), so a slow fallback shows
// in the log even though the call SUCCEEDED. A FAILED call's column stays its bare code, which the
// daily limit reads (reachedModel).
export const fallbackNote = (tries: FailedTry[] | undefined): string | null =>
  tries?.length ? `fallback after ${tries.map((t) => `${t.model} ${t.error} ${t.ms}ms`).join(", ")}` : null;

function finish(tenant: Tenant, id: string, { model, error, usage, latencyMs, fellBack }: Finished) {
  return withTenant(tenant, (tx) =>
    tx.aiRun.updateMany({
      where: { id, workspaceId: tenant.workspaceId },
      data: {
        model,
        status: error ? "FAILED" : "SUCCEEDED",
        error: error ?? fallbackNote(fellBack),
        promptTokens: usage?.promptTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
        thinkingTokens: usage?.thinkingTokens ?? null,
        latencyMs,
      },
    }),
  );
}
