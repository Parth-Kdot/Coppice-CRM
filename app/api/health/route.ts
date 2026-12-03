import { databaseIsUp } from "@/lib/db";

// A public check for an uptime monitor: 200 when the app can reach its database, 503 when it
// can't (for example when Supabase's free tier has paused the project). It reads nothing from any
// workspace and says nothing about why it failed, so it gives a stranger nothing to work with.
export const dynamic = "force-dynamic";

export async function GET() {
  const up = await databaseIsUp();
  return Response.json({ ok: up }, { status: up ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
