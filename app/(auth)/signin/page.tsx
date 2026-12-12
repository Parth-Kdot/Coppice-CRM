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

  return (
    <div className="lg-auth">
      <a className="lg-skip" href="#main">
        Skip to the page
      </a>
      <div className="lg-auth-art" aria-hidden="true">
        <Stool shoots={SHOOTS_THREE} className="lg-auth-stool" />
        <p className="lg-auth-line">New board, same roots.</p>
      </div>
      <main id="main" tabIndex={-1} className="lg-auth-main lg-page-enter">
        <h1 className="lg-auth-title">Coppice</h1>
        <p className="lg-auth-sub">Your team&apos;s shared sponsorship outreach pipeline. Sign in with Google to open it.</p>
        <ErrorLine>{search.error ? "Sign-in didn't finish. Please try again." : null}</ErrorLine>
        <GoogleSignInButton next={next} />
        <p className="lg-auth-who">Joining your club? Use the Google email your workspace owner invited.</p>
        <p className="lg-auth-who">Starting a new club? Sign in, then create your workspace.</p>
        <p className="lg-auth-who">
          By signing in you agree to the{" "}
          <Link href="/terms" className="lg-link lg-auth-tap">
            Terms
          </Link>
          . The{" "}
          <Link href="/privacy" className="lg-link lg-auth-tap">
            Privacy page
          </Link>{" "}
          says what Coppice keeps.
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
