import { makeSignature } from "better-auth/crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { auth } from "@/lib/auth";
import { dbNow } from "@/lib/claims";
import { createDemoWorkspace, DEMO_TTL_MS, isDemoEmail, liveDemoCopy, retryMinutes, returnDemoSlot, sweepDemoWorkspaces, takeDemoSlot } from "@/lib/demo/create";

// POST /try: the landing page's "Try the demo workspace" button. Makes the visitor their own
// private copy of the demo workspace (lib/demo/create.ts), signs them in as that copy's throwaway
// user, and sends them to it. Only POST makes anything, so link prefetchers and crawlers can't.
//
// Someone already signed in with a real account is sent to their own workspaces instead, so the
// button never signs a real person out. A demo visitor whose copy is still there goes back to it.
export const dynamic = "force-dynamic";

const redirectTo = (request: Request, path: string) => Response.redirect(new URL(path, request.url), 303);
// Back to the landing page, which shows a notice beside the button (components/landing/hero.tsx).
// Three refusals, worded differently: the site-wide per-minute brake clears within a minute; this
// network's hourly allowance and the whole site's only when that hour is up, so those two carry the
// wait in whole minutes.
const BUSY = "/?demo=busy#top-of-page";
const hourFull = (kind: "network" | "full", minutes: number) => `/?demo=${kind}&wait=${minutes}#top-of-page`;

// The same check as the weekly brief route: the browser's Sec-Fetch-Site (when it sends one) must
// say same-origin, and the Origin must be this site's own, so another site can't make copies (and
// sign its visitors into them) with a hidden form.
function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  if (origin === new URL(request.url).origin) return true;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const sentTo = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return sentTo !== null && host === sentTo;
}

// The visitor's address. On Vercel the first X-Forwarded-For value is the client: Vercel replaces
// the header, so a visitor can't choose it. Locally there may be none.
function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function GET(request: Request) {
  return redirectTo(request, "/");
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return redirectTo(request, "/");
  const session = await auth.api.getSession({ headers: await headers() });
  if (session && !isDemoEmail(session.user.email)) return redirectTo(request, "/workspaces");

  const now = await dbNow();
  if (session) {
    const current = await liveDemoCopy(session.user.id, now);
    if (current) return redirectTo(request, `/${current}`);
  }

  const ip = clientIp(request);
  const slot = await takeDemoSlot(ip, now);
  if (!slot.ok) {
    if (slot.kind === "sitewide") return redirectTo(request, BUSY);
    return redirectTo(request, hourFull(slot.kind === "network" ? "network" : "full", retryMinutes(slot.retryAfterMs)));
  }
  // Copies past their time are deleted once this visitor has been answered.
  after(() => sweepDemoWorkspaces(now).catch((error) => console.error("Deleting old demo copies failed", error)));
  const copy = await createDemoWorkspace();
  if (!copy) {
    // The per-minute or live-copies brake said no: this press made nothing, so it costs no slot.
    await returnDemoSlot(ip, now);
    return redirectTo(request, BUSY);
  }

  // A real Better Auth session row for the throwaway user, with the same signed cookie Better Auth
  // itself sets after Google sign-in. The cookie lasts as long as the copy does.
  const ctx = await auth.$context;
  const created = await ctx.internalAdapter.createSession(copy.userId, true);
  const cookie = ctx.authCookies.sessionToken;
  const value = `${created.token}.${await makeSignature(created.token, ctx.secret)}`;
  const attrs = [
    `${cookie.name}=${encodeURIComponent(value)}`,
    `Path=${cookie.attributes.path ?? "/"}`,
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(DEMO_TTL_MS / 1000)}`,
  ];
  if (cookie.attributes.secure) attrs.push("Secure");

  return new Response(null, {
    status: 303,
    headers: { Location: new URL(`/${copy.workspaceId}`, request.url).toString(), "Set-Cookie": attrs.join("; "), "Cache-Control": "no-store" },
  });
}
