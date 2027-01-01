import { isFeatureOn } from "@/lib/features";
import { Entry } from "./feature-entry";
import { FEATURES } from "./copy";
import { OpenFeatures } from "./open-features";

// Every feature, folded under the screenshots of the app: one ruled line with the heading and the
// toggle. "See all features" is a plain details element, so it needs no script (with script, the nav's
// Features link opens it too); opened, it is a ruled grid of cards, each with its detail behind a button.
// A feature this server keeps switched off (lib/features.ts) is not advertised either.
function shownItems() {
  return FEATURES.items.filter(
    (item) => (item.icon !== "scout" || isFeatureOn("SHOW_PROSPECT_SCOUT")) && (item.icon !== "brief" || isFeatureOn("SHOW_RESEARCH_BRIEF")),
  );
}

export function Features() {
  const items = shownItems();
  return (
    <div id="features" className="ld-features">
      <div className="ld-features-head">
        <h3 id="features-title" className="ld-h3">
          {FEATURES.headline}
        </h3>
        <p>{FEATURES.sub}</p>
      </div>
      <OpenFeatures />
      <details className="ld-more">
        <summary className="ld-more-toggle">
          <span className="ld-more-closed">
            {FEATURES.seeAll} ({items.length})
          </span>
          <span className="ld-more-open">{FEATURES.seeFewer}</span>
          <svg className="ld-more-chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M3.5 6l4.5 4.5L12.5 6" />
          </svg>
        </summary>
        <ol className="ld-index">
          {items.map((item) => (
            <Entry key={item.title} item={item} />
          ))}
        </ol>
      </details>
    </div>
  );
}
