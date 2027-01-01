import { createSign, generateKeyPairSync } from "node:crypto";
import { auth } from "@/lib/auth";
import { appUrl } from "@/lib/mcp/config";

// A whole Google sign-in through the app's own Better Auth, with Google's two endpoints (the token
// exchange and its public keys) answered here. Call restore() afterwards.

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KID = "test-google-key";
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function idToken(claims: Record<string, unknown>): string {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", typ: "JWT", kid: KID })}.${b64({ iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, iat: now, exp: now + 3600, ...claims })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
}

export type GooglePerson = { sub: string; email: string; name: string };
export const GOOGLE_TOKENS = { access_token: "ya29.plain-access-token", refresh_token: "1//plain-refresh-token" };

// Returns the callback's answer: where it sends the browser, and the cookies it sets.
export async function signInWithGoogle(person: GooglePerson): Promise<{ status: number; location: string | null; cookie: string }> {
  const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const started = await auth.handler(
    new Request(new URL("/api/auth/sign-in/social", appUrl()), {
      method: "POST",
      headers: { "content-type": "application/json", origin: new URL(appUrl()).origin, "x-forwarded-for": ip },
      body: JSON.stringify({ provider: "google", callbackURL: "/workspaces" }),
    }),
  );
  const google = new URL(((await started.json()) as { url: string }).url);
  const cookie = started.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === "https://oauth2.googleapis.com/token") {
      const nonce = google.searchParams.get("nonce");
      return Response.json({ ...GOOGLE_TOKENS, expires_in: 3599, scope: "openid email profile", token_type: "Bearer", id_token: idToken({ ...person, email_verified: true, ...(nonce && { nonce }) }) });
    }
    if (url.startsWith("https://www.googleapis.com/oauth2/v3/certs")) return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" }] });
    return realFetch(input, init);
  }) as typeof fetch;
  try {
    const back = new URL("/api/auth/callback/google", appUrl());
    back.search = new URLSearchParams({ code: "test-code", state: google.searchParams.get("state") ?? "" }).toString();
    const response = await auth.handler(new Request(back, { headers: { cookie, "x-forwarded-for": ip } }));
    return { status: response.status, location: response.headers.get("location"), cookie: response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  } finally {
    globalThis.fetch = realFetch;
  }
}
