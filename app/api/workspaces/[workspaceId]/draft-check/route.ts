import { AuthzError, requireMembership } from "@/lib/authz";
import { checkNewDrafts } from "@/lib/drafts";
import { sameOrigin } from "@/lib/same-origin";
import { newDraftsSchema, workspaceIdSchema } from "@/lib/validation";

// The draft panel asks this right after two new drafts land, to fact-check them with AI while the
// officer already reads them. A route and not a server action, like the Monday brief: Next.js runs
// one tab's server actions one at a time, and this can take up to 20 seconds, which would hold up
// "I sent it" and everything else behind it. POST only, from this site only, for members only.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (status: number) => new Response(null, { status, headers: NO_STORE });

export async function POST(request: Request, ctx: RouteContext<"/api/workspaces/[workspaceId]/draft-check">) {
  if (!sameOrigin(request)) return refuse(403);
  const workspaceId = workspaceIdSchema.safeParse((await ctx.params).workspaceId);
  const body = newDraftsSchema.safeParse(await request.json().catch(() => null));
  if (!workspaceId.success || !body.success) return refuse(400);

  let member;
  try {
    member = await requireMembership(workspaceId.data);
  } catch (error) {
    // The same answer whether the workspace doesn't exist or you aren't in it, so ids can't be probed.
    if (error instanceof AuthzError) return refuse(404);
    throw error;
  }
  return Response.json({ checks: await checkNewDrafts(member, body.data.draftIds) }, { headers: NO_STORE });
}

export function GET() {
  return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "POST" } });
}
