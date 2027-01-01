import { timingSafeEqual } from "node:crypto";
import { dailyCleanup } from "@/lib/cleanup";

// Vercel Cron calls this once a day (vercel.json) for everything that expires on its own
// (lib/cleanup.ts), so it goes even when nobody opens the app. The path keeps the name of the first
// thing it deleted, because vercel.json and Vercel's own cron log point at it. Vercel sends
// CRON_SECRET as a bearer token and the route refuses a call without it, so a flood of requests cannot
// compete with real users for database connections. In production the route refuses every call until
// CRON_SECRET is set. Elsewhere (local, preview) it runs without one: it deletes only what has already
// expired. It answers with no body, so it tells a caller nothing. proxy.ts skips /api, so no page
// logic runs here.
export const dynamic = "force-dynamic";
// A large backlog of expired demo copies can take a while.
export const maxDuration = 60;

// Compared in constant time, so the time a refusal takes says nothing about how much of a guess was right.
function sentSecret(header: string | null, secret: string): boolean {
  const sent = Buffer.from(header ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return sent.length === wanted.length && timingSafeEqual(sent, wanted);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.VERCEL_ENV === "production") {
    // Edits and page views still purge as they go; only the daily run waits for the secret.
    console.warn("CRON_SECRET is not set, so the daily cleanup refuses every call. Add it in the Vercel project settings.");
    return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  if (secret && !sentSecret(request.headers.get("authorization"), secret)) {
    return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  // A database that doesn't answer at all throws before the first step.
  const worked = await dailyCleanup().catch((error) => {
    console.error("The daily cleanup could not start", error);
    return false;
  });
  return new Response(null, { status: worked ? 204 : 500, headers: { "Cache-Control": "no-store" } });
}
