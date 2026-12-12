import Link from "next/link";
import { contactHref } from "@/lib/contact";
import { Logo } from "../brand/logo";
import { FOOTER } from "./copy";

// The site footer, on the landing page and on Privacy and Terms, so the mark, the links and the
// small print sit in the same place everywhere. Away from the landing page the section links point
// back to it.
type Props = { onLanding?: boolean; showSignIn?: boolean; current?: "privacy" | "terms"; className?: string };

export function SiteFooter({ onLanding = false, showSignIn = true, current, className = "" }: Props) {
  return (
    <footer className={`ld-footer ${className}`}>
      <div className="ld-wrap ld-footer-grid">
        <div>
          <p className="ld-foot-mark">
            <Link href="/" className="ld-nav-logo" aria-label="Coppice, home">
              <Logo size={34} />
            </Link>
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="ld-foot-links">
            {FOOTER.links.map((l) => (
              <li key={l.href}>
                <a href={onLanding ? l.href : `/${l.href}`}>{l.label}</a>
              </li>
            ))}
            <li>
              <Link href="/privacy" aria-current={current === "privacy" ? "page" : undefined}>
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/terms" aria-current={current === "terms" ? "page" : undefined}>
                Terms
              </Link>
            </li>
            <li>
              <Link href="/agent" prefetch={false}>
                {FOOTER.agentMode}
              </Link>
            </li>
            <li>
              <a href={contactHref()}>{FOOTER.contact}</a>
            </li>
            {showSignIn && (
              <li>
                <Link href="/signin">Sign in</Link>
              </li>
            )}
          </ul>
        </nav>
        <div className="ld-foot-small">
          <p>{FOOTER.builder}</p>
          <p>{FOOTER.disclaimer}</p>
          <p>{FOOTER.copyright}</p>
          <p className="ld-foot-tag">{FOOTER.tagline}</p>
        </div>
      </div>
    </footer>
  );
}
