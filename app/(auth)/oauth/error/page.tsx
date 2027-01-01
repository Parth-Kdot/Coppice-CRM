import type { Metadata } from "next";
import Link from "next/link";
import { SHOOTS_THREE, Stool } from "@/components/brand/stool";
import "@/components/ledger/ledger.css";
import "@/components/ledger/auth.css";

export const metadata: Metadata = { title: "Connection request not valid" };

// Where a broken connection request lands (lib/mcp/authorize-error.ts). It shows nothing from the
// request itself: the request is exactly what couldn't be trusted.
export default async function OAuthErrorPage({ searchParams }: PageProps<"/oauth/error">) {
  const busy = (await searchParams).reason === "busy";
  return (
    <div className="lg-auth">
      <a className="lg-skip" href="#main">
        Skip to content
      </a>
      <div className="lg-auth-art" aria-hidden="true">
        <Stool shoots={SHOOTS_THREE} className="lg-auth-stool" />
        <p className="lg-auth-line">New board, same roots.</p>
      </div>
      <main id="main" tabIndex={-1} className="lg-auth-main lg-page-enter" data-oauth-error={busy ? "busy" : "invalid"}>
        <h1 className="lg-auth-title">{busy ? "Coppice is busy" : "This connection request isn't valid"}</h1>
        <p className="lg-auth-sub">
          {busy
            ? "Coppice is connecting a lot of agents right now, so nothing was connected. Wait a minute, then start again from your agent."
            : "Nothing was connected. Start again from your agent. If it keeps happening, remove Coppice from your agent and add it again with the address in Settings."}
        </p>
        <p className="lg-auth-back">
          <Link href="/workspaces" className="lg-link">
            Go to your workspaces
          </Link>
        </p>
      </main>
    </div>
  );
}
