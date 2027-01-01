import { cache } from "react";
import { prisma } from "@/lib/db";

// A workspace's own row, or null when there is none, read once per request (React cache): whether it
// exists, the layout, the tab titles, the page, the demo check and the AI checks all ask for the same
// few columns. Server actions and route handlers are not inside a render, so they read afresh.
// It is read before the membership check (an address that is no workspace is a 404 before sign-in
// comes up), so nothing from it may be shown until that check has passed.
export const findWorkspaceRow = cache(async (workspaceId: string) =>
  prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true, slug: true, createdAt: true, claimWindowDays: true, aiEnabled: true, aiMonthlyLimit: true, mcpEnabled: true },
  }),
);
