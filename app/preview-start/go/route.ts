import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo/display";
import { CHANGES, type Change } from "@/preview/changes";
import { mayOpenClubs } from "@/preview/mode";
import { isVisible, STOPS } from "@/preview/routes";
import { consentPath, pathFor } from "@/preview/where";

// GET /preview-start/go?id=<entry> or ?stop=<n>: the page an entry, or the nth stop of the walk, is on,
// in whichever club the reviewer has open. A page that needs a club sends them to open one first.
export const dynamic = "force-dynamic";

const redirectTo = (request: Request, path: string) =>
  new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString(), "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  if (!mayOpenClubs(request)) return new Response("Not found", { status: 404 });
  const query = new URL(request.url).searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  const user = session?.user ?? null;
  // The sign-in page sends someone with a full account on to their club, so the walk leaves it out.
  const skipSignIn = user !== null && !isDemoEmail(user.email);

  const entry = CHANGES.find((c) => c.id === query.get("id"));
  if (entry?.route) return send(entry.route, entry, `id=${entry.id}`, { rv: entry.id });

  let stop = Number(query.get("stop") ?? 0);
  if (!Number.isInteger(stop) || stop < 0) return redirectTo(request, "/changes");
  while (stop < STOPS.length && ((skipSignIn && STOPS[stop] === "/signin") || (isDemoEmail(user?.email) && STOPS[stop] === "/oauth/consent"))) stop++;
  if (stop >= STOPS.length) return redirectTo(request, "/changes?end=1");
  const first = CHANGES.find((c) => isVisible(c) && c.route === STOPS[stop]) as Change;
  // The walk opens the page itself, not the section one entry sits in, but keeps what the page needs asked.
  return send(STOPS[stop], { company: first.company, open: first.open?.startsWith("?") ? first.open : undefined }, `stop=${stop}`, { rvstop: String(stop) });

  async function send(route: string, change: Pick<Change, "open" | "company">, going: string, extra: Record<string, string>) {
    const needsUser = route.startsWith("/[") || route === "/workspaces" || route === "/oauth/consent";
    if (needsUser && !user) return redirectTo(request, `/preview-start?${going}`);
    if (route === "/oauth/consent") return redirectTo(request, await consentPath(request));
    const path = await pathFor(route, change, user?.id ?? null);
    if (!path) return redirectTo(request, `/preview-start?${going}`);
    const url = new URL(path, request.url);
    for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
    return redirectTo(request, url.pathname + url.search + url.hash);
  }
}
