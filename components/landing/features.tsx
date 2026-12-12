import {
  EngravedAsk,
  EngravedBoard,
  EngravedBrief,
  EngravedClaim,
  EngravedDraft,
  EngravedFacts,
  EngravedImport,
  EngravedLog,
  EngravedPlug,
  EngravedQueue,
  EngravedScout,
  EngravedSeal,
  EngravedSheet,
  EngravedStats,
  EngravedWeek,
} from "../ledger/icons";
import Link from "next/link";
import { FEATURES } from "./copy";

// One icon per row and none repeated, so each feature reads as its own thing at a glance.
const ICONS = {
  claim: EngravedClaim,
  queue: EngravedQueue,
  board: EngravedBoard,
  log: EngravedLog,
  import: EngravedImport,
  facts: EngravedFacts,
  draft: EngravedDraft,
  stats: EngravedStats,
  smart: EngravedSheet,
  brief: EngravedBrief,
  assistants: EngravedPlug,
  ask: EngravedAsk,
  capsule: EngravedSeal,
  scout: EngravedScout,
  monday: EngravedWeek,
} as const;

type FeatureItem = (typeof FEATURES.items)[number];

function Entry({ item }: { item: FeatureItem }) {
  const Icon = ICONS[item.icon as keyof typeof ICONS];
  return (
    <li className="ld-entry">
      <Icon size={48} className="ld-entry-icon" />
      <div>
        <h3 className="ld-h3 ld-entry-title">{item.title}</h3>
        <p className="ld-entry-short">{item.short}</p>
        {"tag" in item && item.tag ? <span className="ld-entry-tag">{item.tag}</span> : null}
      </div>
      <p className="ld-entry-long">
        {item.detail}
        {"href" in item && item.href ? (
          <>
            {" "}
            <Link href={item.href} prefetch={false} className="ld-entry-link">
              {item.linkLabel}
            </Link>
          </>
        ) : null}
      </p>
    </li>
  );
}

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
