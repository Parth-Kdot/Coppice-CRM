"use client";

import { usePathname } from "next/navigation";
import { ShellSkeleton } from "@/components/ledger/skeleton";
import WorkspacesLoading from "./workspaces/loading";
import "@/components/ledger/ledger.css";
import "@/components/ledger/shell.css";

// Shown at once while a signed-in page's frame loads: a fresh tab, a reload, or arriving from the
// workspace list or the switcher. The workspace layout reads the sign-in and the workspace before it
// can draw the spine and header, so without this the browser showed an empty page until then.
// Pages inside a workspace keep their own loading.tsx; this one is only reached when the frame
// itself is new. It is a client component only to read the address it is loading, so the
// workspace list gets its own shape instead of a workspace's spine.
export default function AppLoading() {
  const pathname = usePathname();
  if (pathname === "/workspaces" || pathname.startsWith("/workspaces/")) return <WorkspacesLoading />;
  return <ShellSkeleton />;
}
