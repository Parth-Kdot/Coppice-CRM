import { makeSignature } from "better-auth/crypto";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { createDemoWorkspace, DEMO_BUSY_MESSAGE, isDemoEmail } from "@/lib/demo/create";

// POST /try: the landing page's "Try the demo workspace" button. Makes the visitor their own
// private copy of the demo workspace (lib/demo/create.ts), signs them in as that copy's throwaway
// user, and sends them to it. Only POST makes anything, so link prefetchers and crawlers can't.
//
// Someone already signed in with a real account is sent to their own workspaces instead, so the
// button never signs a real person out.
export const dynamic = "force-dynamic";

const redirectTo = (request: Request, path: string) => Response.redirect(new URL(path, request.url), 303);

export async function GET(request: Request) {
  return redirectTo(request, "/");
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session && !isDemoEmail(session.user.email)) return redirectTo(request, "/workspaces");

  const copy = await createDemoWorkspace();
  if (!copy) {
    return new Response(DEMO_BUSY_MESSAGE, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "60" } });
  }

  // A real Better Auth session row for the throwaway user, with the same signed cookie Better Auth
  // itself sets after Google sign-in. It lasts as long as the copy does.
  const ctx = await auth.$context;
  const created = await ctx.internalAdapter.createSession(copy.userId, true);
  const cookie = ctx.authCookies.sessionToken;
  const value = `${created.token}.${await makeSignature(created.token, ctx.secret)}`;
  const attrs = [
    `${cookie.name}=${encodeURIComponent(value)}`,
    `Path=${cookie.attributes.path ?? "/"}`,
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${3 * 60 * 60}`,
  ];
  if (cookie.attributes.secure) attrs.push("Secure");

  return new Response(null, {
    status: 303,
    headers: { Location: new URL(`/${copy.workspaceId}`, request.url).toString(), "Set-Cookie": attrs.join("; "), "Cache-Control": "no-store" },
  });
}
