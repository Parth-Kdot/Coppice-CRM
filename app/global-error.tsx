"use client";

import "./globals.css";

// Shown only when the root layout itself fails, so it brings its own <html> and <body>. Next's
// default version uses inline styles, which the Content-Security-Policy blocks; this one uses
// utility classes from globals.css only. The fonts live in the root layout, so this page falls
// back to the system fonts, which is fine for a page nobody should normally see.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const digest = error instanceof Error ? error.digest : undefined;
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <title>Something went wrong</title>
        <main className="mx-auto grid min-h-dvh max-w-[640px] content-center justify-items-start gap-3.5 px-5 py-12 sm:px-12">
          <h1 className="font-display text-[1.875rem] leading-[1.1] tracking-[-0.015em] text-balance sm:text-[2.625rem]">
            Something went wrong
          </h1>
          <p className="max-w-[46ch] text-[1.0625rem] text-ink-2">Coppice couldn&apos;t load. Try again in a moment.</p>
          {digest && <p className="text-[0.875rem] text-ink-2">If it keeps happening, send the owner this code: {digest}</p>}
          <p className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button
              type="button"
              onClick={() => retry()}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-[3px] bg-moss px-[18px] font-medium text-paper hover:bg-moss-2"
            >
              Try again
            </button>
            {/* A plain link on purpose: next/link needs the app router, which may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/workspaces" className="min-h-11 content-center text-moss underline underline-offset-4">
              Your workspaces
            </a>
          </p>
        </main>
      </body>
    </html>
  );
}
