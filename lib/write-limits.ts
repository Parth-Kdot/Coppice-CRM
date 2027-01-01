import type { Prisma } from "@/generated/prisma/client";
import { AuthzError } from "@/lib/authz";
import { dbNow } from "@/lib/claims";
import { DAY_MS } from "@/lib/dates";
import { countCall, prisma, takeSiteSlot } from "@/lib/db";
import { DEMO_SLUG_PREFIX, DEMO_USER_PREFIX } from "@/lib/demo/create";
import { formatCount } from "@/lib/format";

// What stops one account from filling the database every club shares: how fast a person may save
// through the app, how much in a day, and how many companies a workspace may hold. All are far above
// what a club does by hand. Assistants have their own limits per minute (lib/mcp/rate-limit.ts). Each throws an AuthzError, which
// failure() (lib/action-failure.ts) turns into the message on screen.

// Per person per minute, whatever the workspace. An import preview runs again each time a column is
// changed. Reading a PDF takes a thread and can take 20 seconds (lib/ai/pdf.ts).
export const WRITE_LIMITS = { save: 120, import: 30, pdf: 3, export: 10 } as const;

export async function limitWrites(userId: string, kind: keyof typeof WRITE_LIMITS = "save"): Promise<void> {
  const { count, secondsLeft } = await countCall(userId, kind);
  if (count <= WRITE_LIMITS[kind]) return kind === "save" ? limitDay(userId) : undefined;
  const seconds = Math.max(1, secondsLeft);
  throw new AuthzError(`That's a lot of changes in one minute, so this one wasn't saved. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`);
}

// The most one person may save in a day, in saves, by hand, by import and through agents together. The
// limits above and below still let one account fill the database in minutes: full imports into a
// workspace that is then deleted, which keeps its rows for a week, and into the next one. An import
// counts as one save for every 10,000 characters of the file, so the biggest (3 MB) is about 315.
export const DAY_LIMIT = 3000;
// A demo copy lasts 45 minutes, and anyone can have one without an account.
export const DAY_LIMIT_DEMO = 200;
const CHARS_PER_SAVE = 10_000;
export const importSaves = (text: string) => Math.max(1, Math.ceil(text.length / CHARS_PER_SAVE));

// Counts `saves` toward the person's day, which opens with its first save. Why they can't be made, or null.
export async function dayRefusal(userId: string, saves = 1): Promise<string | null> {
  const now = await dbNow();
  const limit = userId.startsWith(DEMO_USER_PREFIX) ? DAY_LIMIT_DEMO : DAY_LIMIT;
  const taken = await takeSiteSlot(prisma, `saves:${userId}`, limit, now, new Date(now.getTime() - DAY_MS), saves);
  if (taken.ok) return null;
  const hours = Math.max(1, Math.ceil(((taken.openedAt ?? now).getTime() + DAY_MS - now.getTime()) / (60 * 60 * 1000)));
  return `That's more than one person can save in a day, so this wasn't saved. Try again in ${hours} ${hours === 1 ? "hour" : "hours"}.`;
}
export async function limitDay(userId: string, saves = 1): Promise<void> {
  const refusal = await dayRefusal(userId, saves);
  if (refusal) throw new AuthzError(refusal);
}

// Archived companies count: they are still stored, and can come back.
export const MAX_COMPANIES = 10_000;
export const MAX_COMPANIES_DEMO = 200;

// Refuses `adding` more companies when the workspace would go over its maximum. Runs inside the save's
// own withTenant. Two saves at the same moment can both pass and end one or two over, which is fine.
export async function checkCompanyRoom(tx: Prisma.TransactionClient, workspaceId: string, adding: number): Promise<void> {
  const held = await tx.company.count({ where: { workspaceId } });
  if (held + adding <= MAX_COMPANIES_DEMO) return;
  const { slug } = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { slug: true } });
  const max = slug.startsWith(DEMO_SLUG_PREFIX) ? MAX_COMPANIES_DEMO : MAX_COMPANIES;
  if (held + adding <= max) return;
  throw new AuthzError(
    `A workspace can hold ${formatCount(max)} companies, archived ones included. This one has ${formatCount(held)}, so there is no room for ${formatCount(adding)} more.`,
  );
}
