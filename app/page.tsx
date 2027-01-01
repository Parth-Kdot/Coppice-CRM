import type { Metadata } from "next";
import { headers } from "next/headers";
import { HERO } from "@/components/landing/copy";
import { Landing } from "@/components/landing/landing";
import { auth } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo/create";
import { ReviewBanner } from "@/preview/banner";
import { reviewMode } from "@/preview/mode";

// "?demo=busy" and the like are the same page to a search engine.
export const metadata: Metadata = { alternates: { canonical: "/" } };

// The landing page. A visitor who is already signed in sees the same page with its buttons
// pointing at their workspaces instead of at sign-in. Someone in a demo copy still sees sign-in,
// with a way back to their copy beside it.
// "?demo=busy", "?demo=network&wait=<minutes>" and "?demo=full&wait=<minutes>" are where /try sends
// a visitor when no demo copy could be made just now (app/try/route.ts says which is which).
export default async function Home({ searchParams }: { searchParams: Promise<{ demo?: string | string[]; wait?: string | string[] }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const { demo, wait } = await searchParams;
  const visitor = !session ? "guest" : isDemoEmail(session.user.email) ? "demo" : "member";
  return (
    <>
      {reviewMode() && <ReviewBanner />}
      <Landing visitor={visitor} demoBusy={demoBusyNotice(demo, wait)} />
    </>
  );
}

function demoBusyNotice(demo: string | string[] | undefined, wait: string | string[] | undefined): string | null {
  if (demo === "busy") return HERO.demoBusy.sitewide;
  if (demo !== "network" && demo !== "full") return null;
  const parsed = typeof wait === "string" && /^\d{1,2}$/.test(wait) ? Number(wait) : NaN;
  const minutes = parsed >= 1 && parsed <= 60 ? parsed : null;
  return demo === "network" ? HERO.demoBusy.network(minutes) : HERO.demoBusy.sitewideHour(minutes);
}
