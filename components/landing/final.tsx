"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { SHOOTS_MANY, Stool } from "../brand/stool";
import { FINAL, HERO, NAME } from "./copy";
import { SiteFooter } from "./footer";
import { GoogleLink, SignInTerms } from "./google-link";
import type { Visitor } from "./landing";
import { MOTION_OK, setupGsap } from "./motion";

// The final call to action. When the stool scrolls into view its shoots draw once, one after
// another, and the leaves open along them. Nothing repeats. With reduced motion (or without script)
// the finished stool is simply there. Under the buttons, the name in two lines: the stool is what a
// coppiced tree looks like. The footer carries the one line about who built this.
export function Final({ visitor }: { visitor: Visitor }) {
  const root = useRef<HTMLElement>(null);
  const stool = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = root.current;
    const svg = stool.current;
    if (!el || !svg) return;
    const { gsap, ScrollTrigger } = setupGsap();
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const ctx = gsap.context(() => {
        const q = gsap.utils.selector(svg);
        const tl = gsap.timeline({ paused: true, defaults: { ease: "power2.out" }, onComplete: () => svg.classList.remove("ld-draw") });
        q(".lg-shoot").forEach((shoot, i) => {
          const start = i * 0.14;
          tl.fromTo(shoot.querySelectorAll(".lg-stem, .lg-stem-thin"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.0, ease: "lgGrow" }, start);
          shoot.querySelectorAll<SVGGElement>(".lg-leaf").forEach((leaf) => {
            const t = Number(leaf.dataset.t ?? 1);
            tl.fromTo(leaf, { scale: 0, transformOrigin: "0% 50%" }, { scale: 1, duration: 0.3 }, start + 1.0 * (1 - Math.pow(1 - t, 1 / 3)));
          });
        });
        ScrollTrigger.create({ trigger: svg, start: "top 80%", once: true, onEnter: () => tl.play() });
      }, el);
      return () => {
        ctx.revert();
        svg.classList.remove("ld-draw");
      };
    });
    return () => mm.revert();
  }, []);

  return (
    <section ref={root} className="ld-final" aria-labelledby="final-title">
      <div className="ld-wrap ld-grid ld-final-grid">
        <div className="ld-final-art" aria-hidden="true">
          <Stool ref={stool} shoots={SHOOTS_MANY} className="ld-stool ld-final-stool ld-draw ld-draw-shoots" />
        </div>
        <div className="ld-final-copy">
          <h2 id="final-title" className="ld-h2">
            {FINAL.headline}
          </h2>
          <p className="ld-sub">{FINAL.subhead}</p>
          <div className="ld-cta-row">
            {visitor === "member" ? (
              <Link href="/workspaces" className="lg-btn lg-btn-primary ld-btn-lg">
                Open your workspaces
              </Link>
            ) : (
              <>
                <GoogleLink className="lg-btn lg-btn-primary ld-btn-lg" />
                {visitor === "demo" ? (
                  <Link href="/workspaces" className="lg-btn ld-btn-lg">
                    {HERO.backToDemo}
                  </Link>
                ) : (
                  <form action="/try" method="post">
                    <button type="submit" className="lg-btn ld-btn-lg">
                      {HERO.tryDemo}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
          {visitor !== "member" && (
            <p className="ld-micro ld-final-terms">
              <SignInTerms />
            </p>
          )}
          <p className="ld-final-name">
            <b>Coppice</b> (said <span className="ld-final-say">{NAME.pronunciation}</span>). {NAME.paragraph}
          </p>
        </div>
      </div>

      <SiteFooter onLanding showSignIn={visitor !== "member"} />
    </section>
  );
}
