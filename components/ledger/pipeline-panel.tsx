import { StageGlyph } from "@/components/ledger/icons";
import type { Stage } from "@/generated/prisma/enums";
import { STAGE_LABELS, STAGES } from "@/lib/stages";

// The top of the Stats page: where the pipeline stands, as one bar split by stage, before the
// template numbers. An officer opening Stats first wants to know where things are. The bar is an SVG
// (widths as attributes, so the strict style policy holds); the counts are written out under it, so
// the bar is never the only way to read them.
export function PipelinePanel({ counts, boardHref }: { counts: Record<Stage, number>; boardHref: string }) {
  const total = STAGES.reduce((sum, s) => sum + counts[s], 0);
  const shown = STAGES.filter((s) => counts[s] > 0);
  const share = (s: Stage) => (total > 0 ? (counts[s] / total) * 100 : 0);
  // Each part starts where the ones before it end.
  const parts = shown.map((stage, i) => ({ stage, x: shown.slice(0, i).reduce((sum, s) => sum + share(s), 0), width: share(stage) }));
  return (
    <section className="lg-panel lg-pipeline" aria-labelledby="stats-pipeline">
      <div className="lg-panel-head">
        <h2 id="stats-pipeline" className="lg-panel-title">
          Pipeline
        </h2>
        <span className="lg-panel-count">Right now</span>
      </div>
      <div className="lg-panel-body">
        <p className="lg-hint">
          {total.toLocaleString("en-US")} {total === 1 ? "company" : "companies"} on the{" "}
          <a href={boardHref} className="lg-link">
            board
          </a>
          , {counts.COMMITTED.toLocaleString("en-US")} committed.
        </p>
        {total > 0 && (
          <svg className="lg-stagebar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            {parts.map((p) => (
              <rect key={p.stage} x={p.x} y="0" width={p.width} height="10" className="lg-stagebar-part" data-stage={p.stage} />
            ))}
          </svg>
        )}
        <ul className="lg-stagekey">
          {STAGES.map((stage) => (
            <li key={stage} className="lg-stagekey-item" data-stage={stage} data-zero={counts[stage] === 0 || undefined}>
              <span className="lg-stagekey-swatch" aria-hidden="true" />
              <StageGlyph stage={stage} size={14} aria-hidden="true" />
              <span className="lg-stagekey-n">{counts[stage].toLocaleString("en-US")}</span>
              <span className="lg-stagekey-label">{STAGE_LABELS[stage]}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
