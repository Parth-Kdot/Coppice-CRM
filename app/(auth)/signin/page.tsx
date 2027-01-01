import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth-buttons";
import { SHOOTS_THREE, Stool } from "@/components/brand/stool";
import { ErrorLine } from "@/components/ledger/shared";
import { auth } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo/create";
import { safeNextPath } from "@/lib/validation";
import "@/components/ledger/ledger.css";
import "@/components/ledger/auth.css";

export const metadata: Metadata = { title: "Sign in" };

// ?next= is the page someone opened while signed out (lib/authz.ts requireUser): a path on this
// site only, checked again here, and handed to Google as the place to come back to.
// A demo visitor (POST /try) is shown the page, so they can sign in with Google for real.
// ?error= is set by Better Auth when a Google sign-in fails partway (lib/auth.ts, onAPIError).
export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const search = await searchParams;
  const next = safeNextPath(search.next) ?? "/workspaces";
  const session = await auth.api.getSession({ headers: await headers() });
  if (session && !isDemoEmail(session.user.email)) redirect(next);
  // /try sends a visitor who still has a copy back to it.
  const inDemo = Boolean(session);

  return (
    <div className="lg-auth">
      <a className="lg-skip" href="#main">
        Skip to content
      </a>
      <div className="lg-auth-art" aria-hidden="true">
        <Stool shoots={SHOOTS_THREE} className="lg-auth-stool" />
        <p className="lg-auth-line">New board, same roots.</p>
      </div>
      <main id="main" tabIndex={-1} className="lg-auth-main lg-page-enter">
        <h1 className="lg-auth-title">Coppice</h1>
        <p className="lg-auth-sub">Sponsorship outreach tracking for student clubs. Sign in with Google to open your club&apos;s workspace or start one.</p>
        <ErrorLine>{search.error ? "Sign-in didn't finish. Please try again." : null}</ErrorLine>
        {search.deleted && !session && <p className="lg-auth-who" role="status">Your account is deleted and you are signed out.</p>}
        <GoogleSignInButton next={next} className="lg-auth-google" />
        <p className="lg-auth-who">
          Coppice gets your name, email and profile picture from Google. Joining a club? Use the address your owner invited.
        </p>
        {/* A private copy of a made-up workspace, no sign-up (app/try/route.ts). */}
        <form action="/try" method="post" className="lg-auth-who">
          {inDemo ? "Not done looking around?" : "Not ready?"}{" "}
          <button type="submit" className="lg-link lg-auth-tap lg-auth-try">
            {inDemo ? "Back to the demo" : "Try the demo workspace first"}
          </button>
        </form>
        <p className="lg-auth-legal">
          By signing in you agree to the{" "}
          <Link href="/terms" className="lg-link lg-auth-tap">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="lg-link lg-auth-tap">
            Privacy
          </Link>
          .
        </p>
        <nav aria-label="More" className="lg-auth-foot">
          <Link href="/" className="lg-link lg-auth-tap">
            Back to the home page
          </Link>
        </nav>
      </main>
    </div>
  );
}
