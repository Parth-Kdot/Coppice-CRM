import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { CHANGES } from "@/preview/changes";
import { mayOpenClubs } from "@/preview/mode";
import { STOPS, type Stop } from "@/preview/routes";
import { clubOf, keptSession, signInWith } from "@/preview/session";
import { consentPath, pathFor } from "@/preview/where";

// GET /preview-start/go?id=<entry> or ?stop=<n>: the page an entry, or the nth stop of the walk, is on.
// When it shows in another of the reviewer's clubs than the one they are in, this moves them to that
// club first. A club they haven't opened yet sends them to /preview-start to open it.
export const dynamic = "force-dynamic";

// The address is relative, so the browser stays on the host it asked.
const redirectTo = (path: string, cookies: string[] = []) => {
  const answer = new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });
  for (const cookie of cookies) answer.headers.append("Set-Cookie", cookie);
  return answer;
};

export async function GET(request: Request) {
  if (!mayOpenClubs(request)) return new Response("Not found", { status: 404 });
  const query = new URL(request.url).searchParams;
  const entry = CHANGES.find((c) => c.id === query.get("id"));
  const stop = Number(query.get("stop") ?? 0);
  if (!entry && stop === STOPS.length) return redirectTo("/changes?end=1");
  const to: Stop | undefined = entry?.route ? { ...entry, route: entry.route, club: entry.club ?? null } : STOPS[stop];
  if (!to || (query.has("id") && !entry)) return redirectTo("/changes");
  const going = entry ? `id=${entry.id}` : `stop=${stop}`;
  const askForClub = redirectTo(`/preview-start?${going}`);

  // The reviewer as they are, or as the owner of the club this stop shows in.
  let asked = await headers().then((h) => new Headers(h));
  let cookies: string[] = [];
  let user = (await auth.api.getSession({ headers: asked }))?.user ?? null;
  if (to.club && clubOf(user) !== to.club) {
    const kept = keptSession(request, to.club);
    if (!kept) return askForClub;
    cookies = await signInWith(kept);
    asked = new Headers({ cookie: cookies[0].split(";")[0] });
    user = (await auth.api.getSession({ headers: asked }))?.user ?? null;
    if (clubOf(user) !== to.club) return askForClub;
  }
  const needsUser = to.route.startsWith("/[") || to.route === "/workspaces" || to.route === "/oauth/consent";
  if (needsUser && !user) return askForClub;
  if (to.route === "/oauth/consent") return redirectTo(await consentPath(asked.get("cookie") ?? ""), cookies);

  const path = await pathFor(to.route, to, user?.id ?? null);
  if (!path) return askForClub;
  const url = new URL(path, "http://coppice.invalid");
  const show = entry?.id ?? to.show;
  if (show) url.searchParams.set("rv", show);
  if (!entry) url.searchParams.set("rvstop", String(stop));
  return redirectTo(url.pathname + url.search + url.hash, cookies);
}
