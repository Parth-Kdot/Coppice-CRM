import { sameOrigin } from "@/lib/same-origin";
import { createBusyClub, createEmptyClub } from "@/preview/clubs";
import { mayOpenClubs } from "@/preview/mode";
import { sessionCookie } from "@/preview/session";

// POST /preview-start/open: makes a throwaway club and signs the reviewer in as its owner. Review
// previews only (preview/mode.ts); anywhere else there is no such address.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const redirectTo = (request: Request, path: string, headers: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString(), "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request) {
  if (!mayOpenClubs(request)) return new Response("Not found", { status: 404 });
  if (!sameOrigin(request)) return redirectTo(request, "/preview-start");
  const form = await request.formData();
  const kind = form.get("club");
  if (kind !== "empty" && kind !== "busy") return redirectTo(request, "/preview-start");

  const club = kind === "empty" ? await createEmptyClub() : await createBusyClub();
  if (!club) return redirectTo(request, "/preview-start?busy=1");
  // Where the reviewer was going when they were asked to open a club first: "id=..." or "stop=...".
  const going = form.get("going");
  const path = typeof going === "string" && /^(id|stop)=[a-z0-9-]+$/.test(going) ? `/preview-start/go?${going}` : `/${club.workspaceId}`;
  return redirectTo(request, path, { "Set-Cookie": await sessionCookie(club.userId) });
}
