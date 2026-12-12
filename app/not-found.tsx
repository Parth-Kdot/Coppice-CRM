import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { auth } from "@/lib/auth";

// The tab title for an unknown address. The <title> element below covers a layout calling notFound()
// in the production build, where this export did not reach the head.
export const metadata: Metadata = { title: { absolute: "Page not found | Coppice" } };

// Shown for any address the app does not have, and for a workspace or company the signed-in
// person cannot open. It is our own page because the framework's default one adds an inline
// style element, which the Content-Security-Policy rightly blocks. It uses only utility classes
// so that no extra stylesheet is loaded on every other page. The title is an element because exported
// metadata never reached the head on a 404 in the production build, for an unknown address or a
// layout calling notFound().
//
// A signed-out visitor is sent home first; someone signed in, to their workspaces.
const primary = "inline-flex min-h-11 items-center rounded-[3px] bg-moss px-[18px] font-medium text-paper hover:bg-moss-2";
const quiet = "inline-flex min-h-11 items-center text-moss underline underline-offset-4";

export default async function NotFound() {
  const signedIn = Boolean(await auth.api.getSession({ headers: await headers() }));
  return (
    <main className="mx-auto grid min-h-dvh max-w-[640px] content-center justify-items-start gap-3.5 px-5 py-12 sm:px-12">
      <title>Page not found | Coppice</title>
      <Link href="/" className="inline-flex items-center gap-2 text-moss" aria-label="Coppice home">
        <LogoMark size={32} />
        <span className="font-display text-[1.375rem] text-ink">Coppice</span>
      </Link>
      <h1 className="mt-7 font-display text-[1.875rem] leading-[1.1] tracking-[-0.015em] text-balance sm:text-[2.625rem]">
        Page not found
      </h1>
      <p className="max-w-[46ch] text-[1.0625rem] text-ink-2">
        {signedIn
          ? "This page doesn't exist, or it is in a workspace this account can't open. The link may be old or mistyped."
          : "This page doesn't exist. The link may be old or mistyped."}
      </p>
      <p className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-3">
        {signedIn ? (
          <>
            <Link href="/workspaces" className={primary}>
              Your workspaces
            </Link>
            <Link href="/" className={quiet}>
              Home page
            </Link>
          </>
        ) : (
          <>
            <Link href="/" className={primary}>
              Home page
            </Link>
            <Link href="/signin" className={quiet}>
              Sign in
            </Link>
          </>
        )}
      </p>
    </main>
  );
}
