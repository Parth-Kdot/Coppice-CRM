import type { RecapPage } from "./recap-pages";
import { RecapVizView } from "./recap-viz";
import { CapsuleStamp } from "./stamp";

// The year's own story cards fanned out beside "Open your year", so the page shows what opens. The
// first few with a big figure, in their own colours; each slides out from the pile as the page loads
// (CSS, off under reduced motion). Decorative: the reader says it all properly.
const SHOWN = 3;

export function HeroDeck({ pages, label }: { pages: RecapPage[]; label: string }) {
  const figures = pages.filter((page) => page.kind === "figure");
  const withPicture = figures.filter((page) => page.viz && page.viz.type !== "list");
  const cards = (withPicture.length >= SHOWN ? withPicture : figures).slice(0, SHOWN);
  return (
    <div className="lg-cap-deck" aria-hidden="true" data-n={cards.length}>
      {cards.length === 0 ? (
        <CapsuleStamp label={label} size={148} />
      ) : (
        cards.map((page, i) => (
          <div key={page.key} className="lg-cap-mini" data-theme={page.theme} data-i={i}>
            <p className="lg-cap-mini-kicker">{page.kicker}</p>
            <p className="lg-cap-mini-value" data-word={page.word || page.value.length > 5 || undefined}>
              {page.value}
            </p>
            <p className="lg-cap-mini-line">{page.line}</p>
            {page.viz && (
              <div className="lg-cap-viz" data-type={page.viz.type}>
                <RecapVizView viz={page.viz} />
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
