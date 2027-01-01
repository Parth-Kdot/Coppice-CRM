import "@/preview/env"; // review copies only

// The site's public address, so share cards, canonical links and the sitemap are absolute.
// BETTER_AUTH_URL is set wherever Google sign-in works; Vercel's production domain is the
// fallback, then localhost.
export function siteUrl(): URL {
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  for (const candidate of [process.env.BETTER_AUTH_URL, production ? `https://${production}` : undefined]) {
    if (!candidate) continue;
    try {
      return new URL(candidate);
    } catch {
      // A malformed value is skipped rather than breaking every page.
    }
  }
  return new URL("http://localhost:3000");
}
