import { isFeatureOn } from "@/lib/features";
import { AiNote } from "./ai-note";
import { FEATURES } from "./copy";

// The rest of the app as a grid: each card has a small piece of the feature drawn at the top, a title
// and one line. A feature this server keeps switched off (lib/features.ts) is not advertised either.
function shownItems() {
  return FEATURES.items.filter((item) => (item.id !== "scout" || isFeatureOn("SHOW_PROSPECT_SCOUT")) && (item.id !== "brief" || isFeatureOn("SHOW_RESEARCH_BRIEF")));
}

export function Features() {
  return (
    <section id="features" className="ld-sec ld-features" aria-labelledby="features-title">
      <div className="ld-wrap">
        <h2 id="features-title" className="ld-h2">
          {FEATURES.headline}
        </h2>
        <p className="ld-sub">{FEATURES.sub}</p>
        <ul className="ld-feats">
          {shownItems().map((item) => (
            <li key={item.id} className="ld-feat">
              <div className="ld-feat-art" data-id={item.id} aria-hidden="true">
                <Art id={item.id} />
              </div>
              <h3 className="ld-h3">
                {item.title}
                {item.ai && <AiNote />}
              </h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Art({ id }: { id: string }) {
  switch (id) {
    case "import":
      return (
        <>
          <p className="ld-art-slip">sponsors-last-year.csv</p>
          <p className="ld-art-big">
            <b>115</b> companies in
          </p>
        </>
      );
    case "queue":
      return (
        <ul className="ld-art-list">
          <li>
            <b>Voltline Motors</b>
            <em>Due today</em>
          </li>
          <li>
            <b>Brightcell Batteries</b>
            <em>Due today</em>
          </li>
          <li>
            <b>Coilwerk Engineering</b>
            <span>Tomorrow</span>
          </li>
        </ul>
      );
    case "stats":
      return (
        <svg viewBox="0 0 260 96" className="ld-art-bars" focusable="false">
          {[
            ["Career fair thank-you", 67],
            ["Short first ask", 42],
            ["Season recap", 19],
          ].map(([name, rate], i) => (
            <g key={name} transform={`translate(0 ${i * 34})`}>
              <text x="0" y="10">
                {name}
              </text>
              <text x="260" y="10" textAnchor="end">
                {rate}%
              </text>
              <rect x="0" y="16" width="260" height="7" rx="3.5" />
              <rect x="0" y="16" width={(Number(rate) / 100) * 260} height="7" rx="3.5" data-best={i === 0} />
            </g>
          ))}
        </svg>
      );
    case "smart":
      return (
        <>
          <p className="ld-art-slip ld-art-hand">emailed 3/2, try again in Aug</p>
          <p className="ld-art-chips">
            <b>Contacted</b>
            <b>Follow up in August</b>
          </p>
        </>
      );
    case "facts":
      return (
        <ul className="ld-art-facts">
          <li>34 members on 4 subteams</li>
          <li>900 students reached a season</li>
          <li>Gold sponsors get the car door</li>
        </ul>
      );
    case "monday":
      return (
        <dl className="ld-art-week">
          <div>
            <dt>sent</dt>
            <dd>11</dd>
          </div>
          <div>
            <dt>replied</dt>
            <dd>4</dd>
          </div>
          <div>
            <dt>due</dt>
            <dd>6</dd>
          </div>
        </dl>
      );
    case "brief":
      return <p className="ld-art-slip ld-art-hand">&ldquo;Community partnerships open each fall&rdquo;</p>;
    default:
      return (
        <p className="ld-art-chips">
          <b>Oakwick Manufacturing</b>
          <b>Summitgate</b>
          <b>Quarrycrest Logistics</b>
        </p>
      );
  }
}
