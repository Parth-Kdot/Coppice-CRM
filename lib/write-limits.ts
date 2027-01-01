import type { Prisma } from "@/generated/prisma/client";
import { AuthzError } from "@/lib/authz";
import { countCall } from "@/lib/db";
import { DEMO_SLUG_PREFIX } from "@/lib/demo/create";
import { formatCount } from "@/lib/format";

// What stops one account from filling the database every club shares: how fast a person may save
// through the app, and how many companies a workspace may hold. Both are far above what a club does
// by hand. Assistants have their own limits (lib/mcp/rate-limit.ts). Each throws an AuthzError, which
// failure() (lib/action-failure.ts) turns into the message on screen.

// Per person per minute, whatever the workspace. An import preview runs again each time a column is
// changed. Reading a PDF takes a thread and can take 20 seconds (lib/ai/pdf.ts).
export const WRITE_LIMITS = { save: 120, import: 30, pdf: 3, export: 10 } as const;

export async function limitWrites(userId: string, kind: keyof typeof WRITE_LIMITS = "save"): Promise<void> {
  const { count, secondsLeft } = await countCall(userId, kind);
  if (count <= WRITE_LIMITS[kind]) return;
  const seconds = Math.max(1, secondsLeft);
  throw new AuthzError(`That's a lot of changes in one minute, so this one wasn't saved. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`);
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
