import type { RecapViz } from "./recap-pages";

// The small pictures on the recap's story pages. All plain SVG attributes and CSS classes, so the
// strict style policy allows them; every move is a CSS keyframe in capsule.css that reduced motion
// turns off. Each picture repeats numbers the page already says in words, so it is hidden from
// screen readers except where it lists something new (names, the tiles).

export function RecapVizView({ viz }: { viz: RecapViz }) {
  switch (viz.type) {
    case "bars":
      return <Bars bars={viz.bars} />;
    case "steps":
      return <Steps steps={viz.steps} />;
    case "ring":
      return <Ring pct={viz.pct} />;
    case "list":
      return (
        <ol className="lg-cap-vlist">
          {viz.items.map((item, i) => (
            <li key={`${item.label}-${i}`} className="lg-cap-rise">
              <span className="lg-cap-vrank lg-num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="lg-cap-vname">{item.label}</span>
              <span className="lg-cap-vval lg-num">{item.value}</span>
            </li>
          ))}
        </ol>
      );
    case "split":
      return <Split parts={viz.parts} />;
    case "names":
      return (
        <ul className="lg-cap-names" aria-label="Companies that committed">
          {viz.names.map((name, i) => (
            <li key={`${name}-${i}`} className="lg-cap-rise">
              {name}
            </li>
          ))}
          {viz.more > 0 && <li className="lg-cap-rise lg-cap-namesmore">and {viz.more.toLocaleString("en-US")} more</li>}
        </ul>
      );
    case "tiles":
      return (
        <dl className="lg-cap-tiles" data-n={viz.tiles.length}>
          {viz.tiles.map((t) => (
            <div key={t.label} className="lg-cap-tile lg-cap-rise">
              <dt>{t.label}</dt>
              <dd className="lg-num">{t.value}</dd>
            </div>
          ))}
        </dl>
      );
  }
}

// Where the companies went: a labelled bar per step, each as long as its share of the first, with
// its number at the end. The last step (the sponsors) takes the accent colour.
function Steps({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="lg-cap-funnel">
      {steps.map((step, i) => (
        <li key={step.label} className="lg-cap-rise" data-last={i === steps.length - 1 || undefined}>
          <span className="lg-cap-funnelname">{step.label}</span>
          <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <rect x="0" y="0" width="100" height="10" rx="1.5" className="lg-cap-funneltrack" />
            <rect x="0" y="0" width={Math.max(2, (step.value / first) * 100)} height="10" rx="1.5" className="lg-cap-funnelbar" data-i={i} />
          </svg>
          <span className="lg-cap-funnelval lg-num">{step.value.toLocaleString("en-US")}</span>
        </li>
      ))}
    </ol>
  );
}

function Bars({ bars }: { bars: { label: string; value: number; peak: boolean }[] }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const w = 24;
  const h = 120;
  return (
    <svg className="lg-cap-bars" viewBox={`0 0 ${bars.length * w} ${h + 22}`} aria-hidden="true" focusable="false">
      {bars.map((b, i) => {
        const bh = b.value === 0 ? 2 : Math.max(4, Math.round((b.value / max) * h));
        return (
          <g key={b.label} data-peak={b.peak || undefined}>
            <rect className="lg-cap-bar" data-i={i} x={i * w + 3} y={h - bh} width={w - 6} height={bh} rx="2" />
            <text x={i * w + w / 2} y={h + 16} textAnchor="middle" className="lg-cap-barlabel">
              {b.label.slice(0, 1)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Ring({ pct }: { pct: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const on = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <svg className="lg-cap-ring" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
      <circle cx="64" cy="64" r={r} className="lg-cap-ringtrack" />
      <circle cx="64" cy="64" r={r} className="lg-cap-ringfill" strokeDasharray={`${(c * on).toFixed(2)} ${c.toFixed(2)}`} transform="rotate(-90 64 64)" />
    </svg>
  );
}

function Split({ parts }: { parts: { label: string; value: number; pct: number }[] }) {
  const total = Math.max(1, parts.reduce((s, p) => s + p.value, 0));
  // Where each part starts along the bar: the widths of the parts before it.
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + (p.value / total) * 300, 0));
  return (
    <div className="lg-cap-split">
      <svg viewBox="0 0 300 28" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        {parts.map((p, i) => {
          const w = (p.value / total) * 300;
          return <rect key={p.label} x={starts[i]} y="0" width={Math.max(0, w - (i < parts.length - 1 ? 3 : 0))} height="28" data-i={i} className="lg-cap-splitpart" />;
        })}
      </svg>
      <ul className="lg-cap-splitkey">
        {parts.map((p, i) => (
          <li key={p.label} data-i={i} className="lg-cap-rise">
            <span className="lg-cap-splitdot" aria-hidden="true" />
            {p.label} <span className="lg-num">{p.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
