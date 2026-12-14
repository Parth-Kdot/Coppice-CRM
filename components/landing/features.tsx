import { Entry } from "./feature-entry";
import { FEATURES } from "./copy";

// Features: the sheet above and the screenshots already show the everyday ones, so this is a slim
// band with the full list folded away. "See all features" is a plain details element, so it needs
// no script; opened, it is a ruled grid of cards, each with its detail behind a button.
export function Features() {
  return (
    <section id="features" className="ld-sec ld-features" aria-labelledby="features-title">
      <div className="ld-wrap">
        <header className="ld-features-head">
          <h2 id="features-title" className="ld-h2">
            {FEATURES.headline}
          </h2>
          <p className="ld-sub">{FEATURES.sub}</p>
        </header>
        <details className="ld-more">
          <summary className="ld-more-toggle">
            <span className="ld-more-closed">
              {FEATURES.seeAll} ({FEATURES.items.length})
            </span>
            <span className="ld-more-open">{FEATURES.seeFewer}</span>
            <svg className="ld-more-chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M3.5 6l4.5 4.5L12.5 6" />
            </svg>
          </summary>
          <ol className="ld-index">
            {FEATURES.items.map((item) => (
              <Entry key={item.title} item={item} />
            ))}
          </ol>
        </details>
      </div>
    </section>
  );
}
