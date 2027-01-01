import { AuthzError, requireMembership } from "@/lib/authz";
import { boardStamp } from "@/lib/claims";
import { withTenant } from "@/lib/db";
import { workspaceIdSchema } from "@/lib/validation";

// An open board or queue asks this every 20 seconds while someone is using it, and draws itself again
// only when the answer differs from the one it was made with (components/ledger/freshness.tsx). A route
// and not a server action: Next.js runs one tab's actions one at a time, and this must never hold up a
// claim. It reads only, for members only, and is never cached.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (status: number) => new Response(null, { status, headers: NO_STORE });

export async function GET(_request: Request, ctx: RouteContext<"/api/workspaces/[workspaceId]/board-stamp">) {
  const workspaceId = workspaceIdSchema.safeParse((await ctx.params).workspaceId);
  if (!workspaceId.success) return refuse(400);
  let member;
  try {
    member = await requireMembership(workspaceId.data);
  } catch (error) {
    // The same answer whether the workspace doesn't exist or you aren't in it, so ids can't be probed.
    if (error instanceof AuthzError) return refuse(404);
    throw error;
  }
  return Response.json({ stamp: await withTenant(member, (tx) => boardStamp(tx, member.workspaceId)) }, { headers: NO_STORE });
}
