import { StageGlyph } from "@/components/ledger/icons";
import type { Stage } from "@/generated/prisma/enums";
import { STAGE_LABELS, STAGES } from "@/lib/stages";

// The top of the Stats page: how many companies are in each stage, before the template numbers.
// An officer opening Stats first wants to know where the pipeline stands.
export function PipelinePanel({ counts, boardHref }: { counts: Record<Stage, number>; boardHref: string }) {
  const total = STAGES.reduce((sum, s) => sum + counts[s], 0);
  return (
    <section className="lg-panel lg-pipeline" aria-labelledby="stats-pipeline">
      <div className="lg-panel-head">
        <h2 id="stats-pipeline" className="lg-panel-title">
          Pipeline
        </h2>
      </div>
      <p className="lg-hint">
        {total.toLocaleString("en-US")} {total === 1 ? "company" : "companies"} on the{" "}
        <a href={boardHref} className="lg-link">
          board
        </a>
        , {counts.COMMITTED.toLocaleString("en-US")} committed.
      </p>
      <ul className="lg-pipeline-list">
        {STAGES.map((stage) => (
          <li key={stage} className="lg-pipeline-item">
            <span className="lg-pipeline-n">{counts[stage].toLocaleString("en-US")}</span>
            <span className="lg-pipeline-label">
              <StageGlyph stage={stage} size={14} aria-hidden="true" />
              {STAGE_LABELS[stage]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
