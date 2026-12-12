import { Entry } from "./feature-entry";
import { FEATURES } from "./copy";

type FeatureItem = (typeof FEATURES.items)[number];

// Features: one ruled column. The engraved icon sits in the margin, the title and its one line in
// the middle, and the detail on the right. The six features a team uses most show first;
// the rest wait behind "See all features", a plain details element, so it needs no script.
export function Features() {
  const featured: readonly string[] = FEATURES.featured;
  const top = featured.map((key) => FEATURES.items.find((item) => item.icon === key)).filter((item): item is FeatureItem => Boolean(item));
  const rest = FEATURES.items.filter((item) => !featured.includes(item.icon));
  return (
    <section id="features" className="ld-sec ld-features" aria-labelledby="features-title">
      <div className="ld-wrap">
        <header className="ld-features-head">
          <h2 id="features-title" className="ld-h2">
            {FEATURES.headline}
          </h2>
        </header>

        <ol className="ld-index">
          {top.map((item) => (
            <Entry key={item.title} item={item} />
          ))}
        </ol>
        {rest.length > 0 && (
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
            <ol className="ld-index ld-index-more">
              {rest.map((item) => (
                <Entry key={item.title} item={item} />
              ))}
            </ol>
          </details>
        )}
      </div>
    </section>
  );
}
