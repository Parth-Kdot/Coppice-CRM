import { after } from "next/server";
import { dbNow } from "@/lib/claims";
import { sweepDemoWorkspaces } from "@/lib/demo/create";
import { sameOrigin } from "@/lib/same-origin";
import type { Club } from "@/preview/changes";
import { createBusyClub, createDemoClub, createEmptyClub, createSamplesClub, type OpenedClub } from "@/preview/clubs";
import { mayOpenClubs } from "@/preview/mode";
import { CLUBS, signInWith, startSession } from "@/preview/session";

// POST /preview-start/open: makes one throwaway club, or all of them, and signs the reviewer in as its
// owner. Review previews only (preview/mode.ts); anywhere else there is no such address.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const redirectTo = (path: string, cookies: string[] = []) => {
  const answer = new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });
  for (const cookie of cookies) answer.headers.append("Set-Cookie", cookie);
  return answer;
};

const MAKE: Record<Club, () => Promise<OpenedClub | null>> = { busy: createBusyClub, empty: createEmptyClub, samples: createSamplesClub, demo: createDemoClub };

export async function POST(request: Request) {
  if (!mayOpenClubs(request)) return new Response("Not found", { status: 404 });
  if (!sameOrigin(request)) return redirectTo("/preview-start");
  const form = await request.formData();
  const asked = form.get("club");
  const clubs = asked === "all" ? CLUBS : CLUBS.filter((club) => club === asked);
  if (clubs.length === 0) return redirectTo("/preview-start");

  const now = await dbNow();
  after(() => sweepDemoWorkspaces(now).catch((error) => console.error("Deleting old demo copies failed", error)));
  const cookies: string[] = [];
  let home = "";
  for (const club of clubs) {
    const made = await MAKE[club]();
    if (!made) return redirectTo("/preview-start?busy=1", cookies);
    const session = await startSession(club, made.userId);
    cookies.push(session.kept);
    if (home) continue;
    home = `/${made.workspaceId}`;
    cookies.push(...(await signInWith(session.value)));
  }
  // Where the reviewer was going when they were asked to open a club first: "id=..." or "stop=...".
  const going = form.get("going");
  return redirectTo(typeof going === "string" && /^(id|stop)=[a-z0-9-]+$/.test(going) ? `/preview-start/go?${going}` : home, cookies);
}
