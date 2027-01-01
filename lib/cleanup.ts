import { dbNow } from "@/lib/claims";
import { DAY_MS } from "@/lib/dates";
import { PURGE_BATCH, prisma, purgeExpiredPreviousVersions } from "@/lib/db";
import { DEMO_ASSISTANTS, sweepDemoWorkspaces } from "@/lib/demo/create";
import { deleteExpiredWorkspaces } from "@/lib/workspaces";

// What the daily cron deletes (app/api/cron/purge-previous-versions/route.ts). Each of these is also
// cleaned up, or stops working, as people use the app; the cron is for quiet days.

// At most 20 batches a run; the rest go on the next edit, page view or run.
const MAX_BATCHES = 20;
async function purgePreviousVersions(): Promise<void> {
  for (let i = 0; i < MAX_BATCHES; i++) {
    if ((await purgeExpiredPreviousVersions()) < PURGE_BATCH) break;
  }
}

// Anyone can register an assistant (an oauthClient row), and most that nobody allows are never used
// again. Seven days leaves time to finish connecting; after that, an assistant that comes back
// registers afresh, which is what it does for any client id a server no longer knows. A client
// someone has allowed, or that still holds a token, is kept.
export const UNUSED_CLIENT_DAYS = 7;
export async function deleteUnusedClients(now: Date): Promise<number> {
  const { count } = await prisma.oauthClient.deleteMany({
    where: {
      clientId: { notIn: DEMO_ASSISTANTS.map((a) => a.clientId) },
      createdAt: { lt: new Date(now.getTime() - UNUSED_CLIENT_DAYS * DAY_MS) },
      oauthconsents: { none: {} },
      oauthaccesstokens: { none: {} },
      oauthrefreshtokens: { none: {} },
    },
  });
  return count;
}

// Sign-ins that ran out more than a day ago. Better Auth deletes one only when its own browser comes
// back. A session an assistant's refresh token came from is left alone.
async function deleteExpiredSignIns(now: Date): Promise<void> {
  const before = new Date(now.getTime() - DAY_MS);
  await prisma.session.deleteMany({ where: { expiresAt: { lt: before }, oauthrefreshtokens: { none: {} } } });
  await prisma.verification.deleteMany({ where: { expiresAt: { lt: before } } });
}

// Site-wide counts (new demo copies an hour, AI calls a day) from windows that closed long ago: one row per
// network that ever tried the demo would otherwise stay.
const deleteOldCounts = (now: Date) => prisma.siteCounter.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 2 * DAY_MS) } } });

// Runs every step even when one fails, then reports whether all of them worked.
export async function dailyCleanup(): Promise<boolean> {
  const now = await dbNow();
  const steps: [string, () => Promise<unknown>][] = [
    ["previous versions", purgePreviousVersions],
    ["demo copies", () => sweepDemoWorkspaces(now)],
    ["deleted workspaces", () => deleteExpiredWorkspaces(now)],
    ["unused assistants", () => deleteUnusedClients(now)],
    ["old counts", () => deleteOldCounts(now)],
    ["expired sign-ins", () => deleteExpiredSignIns(now)],
  ];
  let worked = true;
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      worked = false;
      console.error(`Daily cleanup of ${name} failed`, error);
    }
  }
  return worked;
}
