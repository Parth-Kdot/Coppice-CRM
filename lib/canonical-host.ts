import type { Redirect } from "next/dist/lib/load-custom-routes";

// The Vercel address the app was first deployed at. It still serves the app, but a Google sign-in
// started there comes back to BETTER_AUTH_URL, a different host without the state cookie, and fails.
export const OLD_HOST = "boilerpitch.vercel.app";

// Sends every request on the old host to the same path on CANONICAL_HOST. 307 (permanent: false)
// keeps the method and body, so a POST still arrives as a POST. Nothing happens while it is unset.
// The value is read when the app is built, so a change needs a new deployment.
export function canonicalHostRedirects(canonicalHost: string | undefined): Redirect[] {
  const host = canonicalHost?.trim();
  if (!host || host === OLD_HOST) return [];
  return [
    {
      source: "/:path*",
      has: [{ type: "host", value: OLD_HOST.replaceAll(".", "\\.") }],
      destination: `https://${host}/:path*`,
      permanent: false,
    },
  ];
}
