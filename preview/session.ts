import { makeSignature } from "better-auth/crypto";
import { auth } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo/display";
import type { Club } from "./changes";

// The reviewer has up to four clubs open at once, each with its own made-up owner. Every club's session
// is kept in a cookie of its own (rv-busy, rv-empty and so on), and going to a page of another club puts
// that one in the app's session cookie.
const SECONDS = 12 * 3600;
export const CLUBS: Club[] = ["busy", "empty", "samples", "demo"];

const keep = (club: Club) => `rv-${club}`;

// Whose owner this is, from the ids clubs.ts gives.
export const clubOf = (user: { id: string; email: string } | null): Club | null =>
  user === null ? null : isDemoEmail(user.email) ? "demo" : user.id.startsWith("review-empty-") ? "empty" : user.id.startsWith("review-samples-") ? "samples" : "busy";

// A real Better Auth session, signed the way Better Auth signs the one it makes after a Google sign-in.
// The same steps as app/try/route.ts.
export async function startSession(club: Club, userId: string): Promise<{ value: string; kept: string }> {
  const ctx = await auth.$context;
  const created = await ctx.internalAdapter.createSession(userId, true);
  const value = encodeURIComponent(`${created.token}.${await makeSignature(created.token, ctx.secret)}`);
  return { value, kept: await cookie(keep(club), value) };
}

// The cookies that sign the reviewer in with a session. Better Auth also keeps a five-minute copy of
// whoever was signed in before, which has to go.
export async function signInWith(value: string): Promise<string[]> {
  const { sessionToken, sessionData } = (await auth.$context).authCookies;
  return [await cookie(sessionToken.name, value), await cookie(sessionData.name, "", 0)];
}

// The session kept for a club, as it stands in the request's cookies.
export function keptSession(request: Request, club: Club): string | null {
  const pair = (request.headers.get("cookie") ?? "").split("; ").find((c) => c.startsWith(`${keep(club)}=`));
  return pair?.slice(keep(club).length + 1) || null;
}

async function cookie(name: string, value: string, seconds = SECONDS): Promise<string> {
  const { secure } = (await auth.$context).authCookies.sessionToken.attributes;
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? "; Secure" : ""}`;
}
