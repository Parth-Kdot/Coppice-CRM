import { AGENT_ICON_PATHS } from "./agent-icons";
import { PROOF } from "./copy";

// How many times the school names repeat inside one half of the carousel track, so a short list
// still fills a wide screen before the loop starts again.
const REPEATS = 4;

// The strip right under the hero: the assistants Coppice connects to, as a quiet row of marks in
// circles, then the schools whose teams use it, looping slowly left. The loop is decorative and
// hidden from screen readers, which read the plain list instead. With reduced motion the loop
// stops and the names sit still in one centered row.
export function Proof() {
  const loop = Array.from({ length: REPEATS }, () => PROOF.schools).flat();
  return (
    <section className="ld-proof" aria-labelledby="proof-agents-title">
      <div className="ld-wrap">
        <div className="ld-proof-agents">
          <div className="ld-proof-agents-copy">
            <h2 id="proof-agents-title" className="ld-h3">
              {PROOF.agentsTitle}
            </h2>
            <p className="ld-proof-body">{PROOF.agentsBody}</p>
          </div>
          <ul className="ld-proof-icons">
            {PROOF.agents.map((agent) => (
              <li key={agent.id} className="ld-proof-agent">
                <span className="ld-proof-circle">
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d={AGENT_ICON_PATHS[agent.id]} />
                  </svg>
                </span>
                <span className="ld-proof-name">{agent.name}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="ld-proof-schools">
          <h2 id="proof-schools-title" className="ld-proof-label">
            {PROOF.schoolsTitle}
          </h2>
          <ul className="sr-only" aria-labelledby="proof-schools-title">
            {PROOF.schools.map((school) => (
              <li key={school}>{school}</li>
            ))}
          </ul>
          <div className="ld-marquee" aria-hidden="true">
            <div className="ld-marquee-track">
              {[0, 1].map((half) => (
                <ul key={half} className="ld-marquee-half">
                  {loop.map((school, i) => (
                    <li key={`${half}-${i}`} className="ld-marquee-item" data-first={i < PROOF.schools.length} data-last={i === PROOF.schools.length - 1}>
                      {school}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
