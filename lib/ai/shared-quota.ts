import type { AiFeature } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { providerOf, ROUTES, type Provider } from "@/lib/ai/client";
import { datesIn } from "@/lib/dates";
import { takeSiteSlot } from "@/lib/db";

// The daily quota of each AI key is shared by every workspace, and the workspace and person limits in
// lib/ai/run.ts can't see past their own workspace. So each provider's calls are also counted for the
// whole site (SiteCounter), by the providers' own day, which starts at midnight in California:
//
// - Once half of the day's calls are gone, a workspace that already made its share today waits until
//   tomorrow, so a few busy (or abusive) accounts can't spend what every other club was going to use.
// - Once all of them are gone, nobody's call goes out. With billing on, this is also the most a day can cost.
//
// The numbers are the app's own. Set them to what the keys really allow with these variables.
const PER_DAY: Record<Provider, { env: string; calls: number }> = {
  gemini: { env: "AI_DAILY_CALLS_GEMINI", calls: 500 },
  groq: { env: "AI_DAILY_CALLS_GROQ", calls: 1000 },
};

export function dailyCalls(provider: Provider): number {
  const { env, calls } = PER_DAY[provider];
  const set = Number(process.env[env]);
  return Number.isInteger(set) && set > 0 ? set : calls;
}
export const fairShare = (calls: number) => Math.max(10, Math.floor(calls / 10));

export const SHARE_USED = "Your workspace has used its share of today's free AI, and the rest is for other clubs. It starts again tomorrow; everything else still works.";

const providerDay = datesIn("America/Los_Angeles");
const dayStart = (now: Date) => providerDay.localMidnight(providerDay.dayString(now));
export const quotaKey = (provider: Provider) => `ai:${provider}`;
const featuresOf = (provider: Provider) => (Object.keys(ROUTES) as AiFeature[]).filter((f) => providerOf(f) === provider);

// Why this workspace's next call can't go out today, or null. Changes nothing. `full`: what people read
// when the whole day's calls are gone.
export async function sharedRefusal(tx: Prisma.TransactionClient, workspaceId: string, feature: AiFeature, now: Date, full: string): Promise<string | null> {
  const provider = providerOf(feature);
  const calls = dailyCalls(provider);
  const since = dayStart(now);
  const row = await tx.siteCounter.findUnique({ where: { key: quotaKey(provider) } });
  const used = row && row.windowStart >= since ? row.count : 0;
  if (used >= calls) return full;
  if (used < calls / 2) return null;
  const mine = await tx.aiRun.count({ where: { workspaceId, createdAt: { gte: since }, feature: { in: featuresOf(provider) } } });
  return mine >= fairShare(calls) ? SHARE_USED : null;
}

// Gives back a call that was counted and never made, so refused clicks can't use up the day.
export async function returnSharedCall(tx: Prisma.TransactionClient, feature: AiFeature, now: Date): Promise<void> {
  await tx.siteCounter.updateMany({
    where: { key: quotaKey(providerOf(feature)), count: { gt: 0 }, windowStart: { gte: dayStart(now) } },
    data: { count: { decrement: 1 } },
  });
}

// Counts one call. False when the day's last one went to someone else a moment ago.
export const takeSharedCall = async (tx: Prisma.TransactionClient, feature: AiFeature, now: Date): Promise<boolean> =>
  (await takeSiteSlot(tx, quotaKey(providerOf(feature)), dailyCalls(providerOf(feature)), now, dayStart(now))).ok;
