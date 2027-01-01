"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "../brand/logo";
import { NAV_LINKS } from "./copy";

// The landing nav: the mark and word, the section links and the main button. The bar is
// solid paper. Below 860 px the section links sit in a menu that opens under the bar, and on a
// phone the main button stays beside Menu with a shorter label.
export function LandingNav({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      // Closing with Escape puts focus back on the Menu button, so keyboard users keep their place.
      menuButton.current?.focus();
    };
    // The open menu comes before its button, so focus moves to its first link, and the page behind
    // takes no focus until the menu closes. A window made wider has no menu to close.
    header.current?.querySelector<HTMLElement>("#ld-sections a")?.focus();
    const behind = Array.from(header.current?.parentElement?.children ?? []).filter((el) => el !== header.current);
    behind.forEach((el) => el.toggleAttribute("inert", true));
    const wide = window.matchMedia("(min-width: 861px)");
    const onWide = () => setOpen(false);
    wide.addEventListener("change", onWide);
    window.addEventListener("keydown", onKey);
    return () => {
      behind.forEach((el) => el.toggleAttribute("inert", false));
      wide.removeEventListener("change", onWide);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const main = signedIn
    ? { href: "/workspaces", label: "Open your workspaces", short: "Workspaces" }
    : { href: "/signin", label: "Sign in with Google", short: "Sign in" };
  return (
    <header ref={header} className="ld-nav" data-open={open}>
      <a className="lg-skip" href="#top-of-page">
        Skip to content
      </a>
      {/* The dimmed page under the open menu; tapping it closes the menu. Escape does the same. */}
      <div className="ld-nav-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
      <div className="ld-nav-in">
        <Link href="/" className="ld-nav-logo" aria-label="Coppice, home">
          <Logo size={34} />
        </Link>
        <nav aria-label="Sections" id="ld-sections">
          <ul className="ld-nav-links">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} onClick={() => setOpen(false)}>
                  {link.label}
                </a>
              </li>
            ))}
            {/* In the phone menu only: the demo, one tap away without scrolling back to the hero. */}
            {!signedIn && (
              <li className="ld-nav-try">
                <form action="/try" method="post">
                  <button type="submit" className="lg-btn lg-btn-primary">
                    Try the demo workspace
                  </button>
                </form>
              </li>
            )}
          </ul>
        </nav>
        <button ref={menuButton} type="button" className="lg-btn ld-nav-menu-btn" aria-expanded={open} aria-controls="ld-sections" onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "Menu"}
        </button>
        <div className="ld-nav-cta">
          <Link href={main.href} className="lg-btn lg-btn-primary" aria-label={main.label}>
            <span className="ld-nav-cta-long">{main.label}</span>
            <span className="ld-nav-cta-short" aria-hidden="true">
              {main.short}
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}
