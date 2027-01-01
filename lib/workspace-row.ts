import { cache } from "react";
import { datesIn, type Dates } from "@/lib/dates";
import { prisma } from "@/lib/db";

// The workspace's own settings row, read once per request (React cache): the layout, the tab
// titles, the page and the AI checks all ask for the same few columns, and a render now reads them
// once between them. Server actions and route handlers are not inside a render, so they read afresh.
// Callers have already checked that the person belongs to the workspace.
export const workspaceRow = cache(async (workspaceId: string) =>
  prisma.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { name: true, claimWindowDays: true, aiEnabled: true, aiMonthlyLimit: true, mcpEnabled: true, timeZone: true },
  }),
);

// The date helpers in the workspace's own time zone.
export const datesOf = async (workspaceId: string): Promise<Dates> => datesIn((await workspaceRow(workspaceId)).timeZone);
