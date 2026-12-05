import { headers } from "next/headers";
import { Landing } from "@/components/landing/landing";
import { auth } from "@/lib/auth";

// The landing page. A visitor who is already signed in sees the same page with its buttons
// pointing at their workspaces instead of at sign-in.
// "?demo=busy" is where /try sends a visitor when no demo copy could be made just now.
export default async function Home({ searchParams }: { searchParams: Promise<{ demo?: string | string[] }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const { demo } = await searchParams;
  return <Landing signedIn={Boolean(session)} demoBusy={demo === "busy"} />;
}
