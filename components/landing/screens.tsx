import { AskScene } from "./ask-scene";
import { BoardScene } from "./board-scene";
import { CapsuleScene } from "./capsule-scene";
import { HERO, SCREENS } from "./copy";
import { DraftScene } from "./draft-scene";
import { Features } from "./features";
import type { Visitor } from "./landing";

// The app, one scene at a time: the board, a draft and its fact check, Ask Coppice, then the Time Capsule
// across the whole page, and the rest of the features as a grid. Each scene plays one thing when it is
// scrolled to, so there is always one place to look.
export function Screens({ visitor }: { visitor: Visitor }) {
  return (
    <>
      <section id="app" className="ld-sec ld-screens" aria-labelledby="screens-title">
        <div className="ld-wrap">
          <header className="ld-screens-head">
            <div>
              <p className="ld-eyebrow">{SCREENS.eyebrow}</p>
              <h2 id="screens-title" className="ld-h2">
                {SCREENS.headline}
              </h2>
            </div>
            {visitor === "guest" && (
              <form action="/try" method="post" className="ld-screens-try">
                <button type="submit" className="lg-btn ld-btn-lg">
                  {HERO.tryDemo}
                </button>
              </form>
            )}
          </header>
          <BoardScene />
          <DraftScene />
          <AskScene />
        </div>
      </section>
      <CapsuleScene />
      <Features />
    </>
  );
}
