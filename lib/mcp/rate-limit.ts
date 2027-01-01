import { dbNow } from "@/lib/claims";
import { countCall, prisma } from "@/lib/db";

// How many MCP tool calls one person may make per minute, across every assistant they connected
// and every server instance (the counts live in the McpRateLimit table, not in memory). Reads are
// cheap; actions change shared data, so they get fewer. An import counts as one action. `listen` is
// not a tool call: it is an agent opening a stream for change notices, which ends at once
// (lib/mcp/server.ts), so an agent that reopens it in a loop is told to wait (lib/mcp/handler.ts).
export const MCP_LIMITS = { read: 60, action: 30, listen: 6 } as const;
export type McpCallKind = keyof typeof MCP_LIMITS;

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number; limit: number };

const MINUTE = 60_000;

// Gives back a call counted this minute that did nothing (a change_stage that must ask the person
// first). Never below zero; a minute that has already turned over has nothing to give back.
export async function returnMcpCall(userId: string, kind: McpCallKind): Promise<void> {
  const now = await dbNow();
  const windowStart = new Date(Math.floor(now.getTime() / MINUTE) * MINUTE);
  await prisma.mcpRateLimit.updateMany({ where: { userId, kind, windowStart, count: { gt: 0 } }, data: { count: { decrement: 1 } } });
}

// Counts this call and says whether it fits.
export async function takeMcpCall(userId: string, kind: McpCallKind): Promise<RateLimitResult> {
  const { count, secondsLeft } = await countCall(userId, kind);
  const limit = MCP_LIMITS[kind];
  return count <= limit ? { ok: true } : { ok: false, limit, retryAfterSeconds: Math.max(1, secondsLeft) };
}
