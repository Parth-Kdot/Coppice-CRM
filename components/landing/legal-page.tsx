import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "../brand/logo";
import { SiteFooter } from "./footer";
import "./landing.css";

// The frame for the two plain pages anyone can read signed out: Privacy and Terms. A header bar
// like the landing page's, one readable column, and the landing page's own footer.
export const LEGAL_UPDATED = "December 12, 2026";

export function LegalPage({ title, intro, current, children }: { title: string; intro: ReactNode; current: "privacy" | "terms"; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-10 focus:rounded-[3px] focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>
      {/* The same bar as the landing page: full width, a hairline under it, the mark and word on
          the left and the green sign-in button on the right. */}
      <header className="border-b border-[var(--rule)] bg-paper">
        <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center justify-between gap-3 px-3.5 sm:px-8">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-[3px] no-underline" aria-label="Coppice, home">
            <Logo size={34} />
          </Link>
          <Link
            href="/signin"
            className="inline-flex min-h-11 items-center justify-center rounded-[3px] border border-moss bg-moss px-3.5 text-[length:var(--fs-2)] leading-[1.1] font-medium whitespace-nowrap text-paper no-underline transition-colors hover:border-moss-2 hover:bg-moss-2"
          >
            Sign in with Google
          </Link>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[720px] flex-1 px-4 pt-10 pb-16 outline-none sm:px-8 sm:pt-14">
        <p className="text-[length:var(--fs-1)] font-semibold tracking-[0.06em] text-ink-2 uppercase">Last updated {LEGAL_UPDATED}</p>
        <h1 className="mt-2 font-display text-[length:var(--fs-6)] leading-[1.05] tracking-[-0.015em] text-ink">{title}</h1>
        <div className="mt-5 max-w-[62ch] text-[length:var(--fs-3)] leading-[1.6] text-ink-2">{intro}</div>
        <div className="mt-10 grid gap-9 text-[length:var(--fs-3)] leading-[1.65] text-ink-2 [&_a]:text-moss [&_a]:underline [&_a]:decoration-1 [&_a]:underline-offset-4 [&_a:hover]:decoration-2 [&_h2]:font-display [&_h2]:text-[length:var(--fs-4)] [&_h2]:leading-[1.2] [&_h2]:text-ink [&_li]:mt-2 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:marker:text-[var(--edge)]">
          {children}
        </div>
      </main>

      <div className="ld-legal-foot">
        <SiteFooter current={current} />
      </div>
    </div>
  );
}

// A titled section of a legal page.
export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  const id = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <div className="mt-3 grid gap-3">{children}</div>
    </section>
  );
}
