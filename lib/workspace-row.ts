import { cache } from "react";
import { datesIn, type Dates } from "@/lib/dates";
import { prisma } from "@/lib/db";

// A workspace's own row, or null when there is none or an owner deleted it, read once per request
// (React cache): whether it exists, the layout, the tab titles, the page, the demo check, the AI checks
// and the time zone all ask for the same few columns. Server actions and route handlers are not inside a
// render, so they read afresh.
// It is read before the membership check (an address that is no workspace is a 404 before sign-in
// comes up), so nothing from it may be shown until that check has passed.
export const findWorkspaceRow = cache(async (workspaceId: string) =>
  prisma.workspace.findUnique({
    where: { id: workspaceId, deletedAt: null },
    select: { name: true, slug: true, createdAt: true, claimWindowDays: true, aiEnabled: true, aiMonthlyLimit: true, mcpEnabled: true, timeZone: true },
  }),
);

// The same row for callers who have already checked that the person belongs to the workspace.
export async function workspaceRow(workspaceId: string) {
  const row = await findWorkspaceRow(workspaceId);
  if (!row) throw new Error("That workspace doesn't exist.");
  return row;
}

// The date helpers in the workspace's own time zone.
export const datesOf = async (workspaceId: string): Promise<Dates> => datesIn((await workspaceRow(workspaceId)).timeZone);
