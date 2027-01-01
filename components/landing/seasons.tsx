"use client";

import { useEffect, useRef } from "react";
import { SEASONS } from "./copy";
import { PIN_OK, setupGsap } from "./motion";
import { Captions, RightPage } from "./seasons-book";
import { Scene } from "./seasons-scene";
import { SEASON_PROGRESS, buildSeasonsTimeline, seasonAt } from "./seasons-timeline";
import "./seasons.css";

// How it works, as one scene that stays put while the page scrolls past it (wide screens only; a phone
// or a tablet gets the static page), scrubbed by the scroll position. The section is seven tenths of a
// screen taller per season than the scene, and the scene is position: sticky inside it (seasons.css),
// so holding it still never shifts the layout.
// Four seasons of a board, told with the demo club's companies and officers (Northfield Motorsport),
// each one a step of the product, each with three beats that tick off on the left page while they
// happen on the right:
//   Autumn, Import: three rows of the old sheet are read and a shoot grows with each, the columns are
//     mapped, a look-alike pair is flagged and skipped, and the summary lands.
//   Winter, Claim: company names hang from the stems; the ticket's Claim button becomes the solid
//     "Yours until" chip as the gilt ribbon drops on Voltline Motors; a second officer is held off and the
//     held tag shakes.
//   Spring, Log and follow up: a log entry fills in and is saved into the first ledger row; the
//     company comes back as due today and its stage glyph fills from Contacted to Replied.
//   Summer, Turnover: a clean cut sweeps down, the leaves fall as slips, the old chair line is struck
//     through, a double rule closes the board year, the new chair is written under it, and five
//     shoots regrow from the same roots, the names hanging from them again. Every row above stays.
// Without motion (or script) the section is a short plain page: the scene in summer beside the four
// steps as captions. The right page's panes belong to the animation and stay out of it.

export function Seasons() {
  const root = useRef<HTMLElement>(null);
  // The pinned scene's scroll range while it runs, so a season tab can jump the scene to that season.
  const range = useRef<{ start: number; end: number } | null>(null);

  // A tab scrolls to the moment its season's beats are done (pinned scene), or, on the static page
  // (a phone, reduced motion), to that season's caption.
  const jump = (i: number) => {
    const el = root.current;
    if (!el) return;
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const r = range.current;
    if (r) {
      window.scrollTo({ top: r.start + (r.end - r.start) * SEASON_PROGRESS(i), behavior: instant ? "auto" : "smooth" });
      return;
    }
    el.querySelector(`.ld-caption[data-i="${i}"]`)?.scrollIntoView({ behavior: instant ? "auto" : "smooth", block: "center" });
  };

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const { gsap, ScrollTrigger } = setupGsap();
    const mm = gsap.matchMedia();

    mm.add(PIN_OK, () => {
      el.dataset.motion = "on";
      el.dataset.season = "0";
      const ctx = gsap.context(() => {
        const tl = buildSeasonsTimeline(el, gsap);
        const trigger = ScrollTrigger.create({
          trigger: el,
          start: "top top",
          end: "bottom bottom",
          // A short lag smooths the scrub, so the quicker pace still reads as one motion.
          scrub: 0.6,
          animation: tl,
          onRefresh: (self) => {
            range.current = { start: self.start, end: self.end };
          },
          onUpdate: (self) => {
            const season = String(seasonAt(self.progress));
            if (el.dataset.season !== season) el.dataset.season = season;
          },
        });
        range.current = { start: trigger.start, end: trigger.end };
      }, el);
      return () => {
        ctx.revert();
        range.current = null;
        delete el.dataset.motion;
        el.dataset.season = "3";
      };
    });

    return () => mm.revert();
  }, []);

  return (
    <section ref={root} id="how" className="ld-seasons" data-season="3" aria-labelledby="seasons-title">
      <div className="ld-seasons-hold">
        <div className="ld-tints" aria-hidden="true">
          <i className="ld-tint ld-tint-0" />
          <i className="ld-tint ld-tint-1" />
          <i className="ld-tint ld-tint-2" />
          <i className="ld-tint ld-tint-3" />
        </div>
        <div className="ld-wrap ld-seasons-in">
          <header className="ld-seasons-head">
            <div className="ld-seasons-title">
              <p className="ld-eyebrow">How it works</p>
              <h2 id="seasons-title" className="ld-h2 ld-seasons-h2">
                {SEASONS.headline}
              </h2>
            </div>
            <ol className="ld-season-tabs" aria-label="Jump to a season">
              {SEASONS.steps.map((s, i) => (
                <li key={s.season}>
                  <button type="button" className="ld-stab" data-i={i} onClick={() => jump(i)}>
                    <span className="lg-sc ld-stab-season">{s.season}</span>
                    <span className="ld-stab-step">{s.tab}</span>
                  </button>
                </li>
              ))}
            </ol>
          </header>

          <div className="ld-stage">
            <div className="ld-book">
              <div className="ld-page ld-page-left">
                <Captions />
              </div>

              <div className="ld-scene-wrap">
                <Scene />
              </div>

              <div className="ld-page ld-page-right">
                <RightPage />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
