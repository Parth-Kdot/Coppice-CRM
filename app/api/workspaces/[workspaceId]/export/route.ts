import { AuthzError, requireOwner } from "@/lib/authz";
import { dbNow } from "@/lib/claims";
import { datesIn } from "@/lib/dates";
import { exportCsv } from "@/lib/export";
import { exportSchema } from "@/lib/validation";
import { workspaceRow } from "@/lib/workspaces";
import { limitWrites } from "@/lib/write-limits";

// Settings > Export your data: one CSV of the workspace's companies, contacts or outreach. Owners only,
// because contacts are people's names and addresses. A plain link, so the browser saves the file
// as it arrives.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request, ctx: RouteContext<"/api/workspaces/[workspaceId]/export">) {
  const parsed = exportSchema.safeParse({
    workspaceId: (await ctx.params).workspaceId,
    what: new URL(request.url).searchParams.get("what"),
  });
  if (!parsed.success) return new Response(null, { status: 400, headers: NO_STORE });
  const { workspaceId, what } = parsed.data;

  let owner;
  try {
    owner = await requireOwner(workspaceId);
  } catch (error) {
    // The same answer for an officer, a stranger and a workspace that doesn't exist.
    if (error instanceof AuthzError) return new Response(null, { status: 404, headers: NO_STORE });
    throw error;
  }
  try {
    await limitWrites(owner.userId, "export");
  } catch (error) {
    if (!(error instanceof AuthzError)) throw error;
    return new Response("That's a lot of downloads in one minute. Go back and try again in a minute.", {
      status: 429,
      headers: { ...NO_STORE, "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const { name, timeZone } = await workspaceRow(workspaceId);
  // Letters and digits only, since this goes into a header.
  const slug = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
  return new Response(exportCsv(owner, what), {
    headers: {
      ...NO_STORE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-${what}-${datesIn(timeZone).dayString(await dbNow())}.csv"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
