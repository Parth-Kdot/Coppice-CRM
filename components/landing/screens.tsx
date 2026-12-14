import { SCREENS } from "./copy";
import { Features } from "./features";
import { Shot } from "./shot";

// The app as it is: screenshots of the demo workspace (Northfield Motorsport, made up), each with a
// title and one line. The board runs wide beside its caption; under it, the two drafts with their fact
// check sit beside a column with Ask Coppice and three Time Capsule cards, and the full feature list
// is folded under them all. On a phone everything stacks: the wide board and the Ask answer scroll
// sideways inside their frames, and the drafts and cards become a swipeable row.
// No script: these are plain images in figures.
export function Screens() {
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
        </header>

        <figure className="ld-screen ld-screen-board">
          <figcaption className="ld-screen-cap">
            <h3 className="ld-h3">{board.title}</h3>
            <p>{board.body}</p>
          </figcaption>
          <div className="ld-shotframe ld-shotframe-wide" tabIndex={0} role="region" aria-label={board.title}>
            <Shot image={board} sizes="(max-width: 640px) 760px, (max-width: 960px) 92vw, 880px" className="ld-shot" />
          </div>
        </figure>

        <div className="ld-screens-grid">
          <figure id="ai" className="ld-screen ld-screen-drafts">
            <figcaption className="ld-screen-cap">
              <h3 className="ld-h3">{drafts.title}</h3>
              <p>{drafts.body}</p>
              <p className="ld-screen-note">{drafts.optional}</p>
            </figcaption>
            <div className="ld-swipe" tabIndex={0} role="region" aria-label={drafts.title}>
              {drafts.shots.map((shot) => (
                <div key={shot.src} className="ld-shotframe ld-swipe-item">
                  <Shot image={shot} sizes="(max-width: 640px) 78vw, (max-width: 960px) 45vw, 330px" className="ld-shot" />
                </div>
              ))}
            </div>
            <p className="ld-swipe-hint" aria-hidden="true">
              {SCREENS.scrollHint}
            </p>
          </figure>

          <div className="ld-screens-side">
            <figure className="ld-screen ld-screen-ask">
              <figcaption className="ld-screen-cap">
                <h3 className="ld-h3">{ask.title}</h3>
                <p>{ask.body}</p>
              </figcaption>
              <div className="ld-shotframe ld-shotframe-ask" tabIndex={0} role="region" aria-label={ask.title}>
                <Shot image={ask} sizes="(max-width: 640px) 600px, (max-width: 960px) 92vw, 480px" className="ld-shot" />
              </div>
            </figure>

            <figure className="ld-screen ld-screen-capsule">
              <figcaption className="ld-screen-cap">
                <h3 className="ld-h3">{capsule.title}</h3>
                <p>{capsule.body}</p>
              </figcaption>
              <div className="ld-swipe ld-cards" tabIndex={0} role="region" aria-label={capsule.title}>
                {capsule.shots.map((shot) => (
                  <div key={shot.src} className="ld-swipe-item ld-card">
                    <Shot image={shot} sizes="(max-width: 640px) 56vw, 180px" className="ld-shot" />
                  </div>
                ))}
              </div>
            </figure>
          </div>
        </div>

        <Features />
      </div>
    </section>
  );
}
