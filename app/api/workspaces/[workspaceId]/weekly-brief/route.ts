import { AuthzError, requireMembership } from "@/lib/authz";
import { sameOrigin } from "@/lib/same-origin";
import { workspaceIdSchema } from "@/lib/validation";
import { ensureWeeklyBrief, readWeeklyBrief } from "@/lib/weekly-brief";

// The queue home's browser asks this once, after the page has rendered, to write the week's Monday
// brief (lib/weekly-brief). A route and not a server action: Next.js runs one tab's server actions
// one at a time, and this call can take up to 30 seconds, which would hold up Claim and Log
// outreach behind it. POST only, from this site only, for members only, and never cached.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
const refuse = (status: number) => new Response(null, { status, headers: NO_STORE });

export async function POST(request: Request, ctx: RouteContext<"/api/workspaces/[workspaceId]/weekly-brief">) {
  if (!sameOrigin(request)) return refuse(403);
  const parsed = workspaceIdSchema.safeParse((await ctx.params).workspaceId);
  if (!parsed.success) return refuse(400);

  let member;
  try {
    member = await requireMembership(parsed.data);
  } catch (error) {
    // The same answer whether the workspace doesn't exist or you aren't in it, so ids can't be probed.
    if (error instanceof AuthzError) return refuse(404);
    throw error;
  }

  const outcome = await ensureWeeklyBrief(member);
  // With AI off nothing was written, and the page already shows the counted lines.
  return json({ outcome, brief: outcome === "off" ? null : await readWeeklyBrief(member) });
}

export function GET() {
  return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "POST" } });
}
