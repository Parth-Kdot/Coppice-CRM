import { headers } from "next/headers";
import { Landing } from "@/components/landing/landing";
import { auth } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo/create";

// The landing page. A visitor who is already signed in sees the same page with its buttons
// pointing at their workspaces instead of at sign-in. Someone in a demo copy still sees sign-in,
// with a way back to their copy beside it.
// "?demo=busy" is where /try sends a visitor when no demo copy could be made just now.
export default async function Home({ searchParams }: { searchParams: Promise<{ demo?: string | string[] }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const { demo } = await searchParams;
  const visitor = !session ? "guest" : isDemoEmail(session.user.email) ? "demo" : "member";
  return <Landing visitor={visitor} demoBusy={demo === "busy"} />;
}
