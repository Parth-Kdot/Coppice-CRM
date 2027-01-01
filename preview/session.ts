import { makeSignature } from "better-auth/crypto";
import { auth } from "@/lib/auth";

const HOURS = 12;

// A real Better Auth session for a throwaway user, with the cookie Better Auth itself sets after a
// Google sign-in. The same steps as app/try/route.ts.
export async function sessionCookie(userId: string): Promise<string> {
  const ctx = await auth.$context;
  const created = await ctx.internalAdapter.createSession(userId, true);
  const cookie = ctx.authCookies.sessionToken;
  const value = `${created.token}.${await makeSignature(created.token, ctx.secret)}`;
  const attrs = [`${cookie.name}=${encodeURIComponent(value)}`, `Path=${cookie.attributes.path ?? "/"}`, "HttpOnly", "SameSite=Lax", `Max-Age=${HOURS * 3600}`];
  if (cookie.attributes.secure) attrs.push("Secure");
  return attrs.join("; ");
}
