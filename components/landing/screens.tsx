import { HERO, SCREENS } from "./copy";
import { Features } from "./features";
import { ScrollFrame } from "./scroll-frame";
import type { Visitor } from "./landing";
import { Shot } from "./shot";

// The app as it is: screenshots of the demo workspace (Northfield Motorsport, made up), each with a
// title and one line. The board runs wide beside its caption; under it, a draft and its fact check sit
// beside Ask Coppice, then three Time Capsule cards, all flat in the same thin frame, and the full feature list is folded under them
// all. On a phone everything stacks: the wide board scrolls sideways inside its frame, and the draft
// and its check become a row to swipe.
export function Screens({ visitor }: { visitor: Visitor }) {
  const { board, drafts, ask, capsule } = SCREENS;
  return (
    <section id="app" className="ld-sec ld-screens" aria-labelledby="screens-title">
      <div className="ld-wrap">
        <header className="ld-screens-head">
          <p className="ld-eyebrow">{SCREENS.eyebrow}</p>
          <h2 id="screens-title" className="ld-h2">
            {SCREENS.headline}
          </h2>
          <p className="ld-sub">{SCREENS.sub}</p>
          {/* The same private copy as the hero's button. A demo visitor goes back to theirs, and a
              member has their own workspaces to open. */}
          {visitor !== "member" && (
            <form action="/try" method="post" className="ld-screens-try">
              <button type="submit" className="lg-btn">
                {visitor === "demo" ? HERO.backToDemo : SCREENS.tryIt}
              </button>
              {visitor === "guest" && <span className="ld-micro">{SCREENS.tryNote}</span>}
            </form>
          )}
        </header>

        <figure className="ld-screen ld-screen-board">
          <figcaption className="ld-screen-cap">
            <h3 className="ld-h3">{board.title}</h3>
            <p>{board.body}</p>
          </figcaption>
          <ScrollFrame className="ld-shotframe ld-shotframe-wide" label={board.title}>
            <Shot image={board} sizes="(max-width: 640px) 900px, (max-width: 960px) 92vw, 880px" className="ld-shot" />
          </ScrollFrame>
        </figure>

        <div className="ld-screens-grid">
          <figure id="ai" className="ld-screen ld-screen-drafts">
            <figcaption className="ld-screen-cap">
              <h3 className="ld-h3">{drafts.title}</h3>
              <p>{drafts.body}</p>
              <p className="ld-screen-note">{drafts.optional}</p>
            </figcaption>
            <ScrollFrame className="ld-swipe" label={drafts.title}>
              {drafts.shots.map((shot) => (
                <div key={shot.src} className="ld-shotframe ld-swipe-item">
                  <Shot image={shot} sizes="(max-width: 640px) 78vw, (max-width: 960px) 45vw, 330px" className="ld-shot" />
                </div>
              ))}
            </ScrollFrame>
            <p className="ld-swipe-hint" aria-hidden="true">
              {SCREENS.scrollHint}
            </p>
          </figure>

          <figure className="ld-screen ld-screen-ask">
            <figcaption className="ld-screen-cap">
              <h3 className="ld-h3">{ask.title}</h3>
              <p>{ask.body}</p>
              <p className="ld-screen-note">{ask.optional}</p>
            </figcaption>
            <div className="ld-shotframe">
              <Shot image={ask} sizes="(max-width: 640px) 92vw, 430px" className="ld-shot" />
            </div>
          </figure>
        </div>

        <figure className="ld-screen ld-screen-capsule">
          <figcaption className="ld-screen-cap">
            <h3 className="ld-h3">{capsule.title}</h3>
            <p>{capsule.body}</p>
          </figcaption>
          <div className="ld-cards">
            {capsule.shots.map((shot) => (
              <div key={shot.src} className="ld-shotframe ld-card">
                <Shot image={shot} sizes="(max-width: 640px) 30vw, 280px" className="ld-shot" />
              </div>
            ))}
          </div>
        </figure>

        <Features />
      </div>
    </section>
  );
}
