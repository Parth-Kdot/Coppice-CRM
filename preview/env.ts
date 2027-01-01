// Fills in what a Vercel preview can work out by itself, so a review copy needs only REVIEW_MODE, a
// database and a secret. Imported first by the files that read these settings, because Next.js may load
// them before instrumentation runs. Does nothing outside review mode.
import { reviewMode } from "./mode";

export const NO_AI_KEY = "review-copy-has-no-key";

if (reviewMode() && !process.env.GEMINI_API_KEY) {
  // The demo club's AI answers are samples that never leave the server, but its screens only open when
  // there is a key. The busy club gets AI switched off instead (clubs.ts), since a real call would fail.
  process.env.GEMINI_API_KEY = NO_AI_KEY;
}
if (reviewMode() && process.env.VERCEL_ENV === "preview") {
  // The branch's address stays the same from one deployment to the next.
  const host = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  // Always the preview's own address: one copied from production would send people there.
  if (host) process.env.BETTER_AUTH_URL = `https://${host}`;
  // Google can't send people back to a preview's address, so real keys would be no use here.
  process.env.GOOGLE_CLIENT_ID ||= "review-copy-has-no-google";
  process.env.GOOGLE_CLIENT_SECRET ||= "review-copy-has-no-google";
}
