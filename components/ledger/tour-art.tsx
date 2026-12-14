import type { Illustration } from "@/lib/onboarding-steps";
import { STAGE_LABELS } from "@/lib/stages";

// Drawings in the tour card (tour.css draws and animates them). Decorative: the sentence above says
// everything, so they are hidden from screen readers.
//
//   An empty workspace has no row to claim, no log form and no board yet: the claim, log and board
//   cards show a small moving picture of each instead (a row being claimed, the log form filling
//   in, a card moving to the next column), looping while the card is open.
//   The AI cards never press a real AI button on Show me (that would spend a credit, or do nothing
//   you can see): the card plays what pressing it gives you instead (two drafts writing themselves,
//   an explanation typing in, the hand-off moving through its steps), once, and keeps the result.
//
// Under reduced motion nothing moves: each drawing shows its finished state.

const Hand = () => (
  <svg className="lg-tour-art-hand" width="16" height="18" viewBox="0 0 22 24" fill="none" aria-hidden="true">
    <path d="M3 2.5 18.5 13l-7 1.4-3.9 6.4L3 2.5Z" fill="#fbf8f1" stroke="#1f1b14" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

// A word that changes partway through the loop (Claim becomes Yours): both are laid in the same
// place and cross-fade.
const Swap = ({ from, to }: { from: string; to: string }) => (
  <span className="lg-tour-art-swap">
    <span className="lg-tour-art-was">{from}</span>
    <span className="lg-tour-art-now">{to}</span>
  </span>
);

export function Drawing({ kind, days = 14, play = "loop" }: { kind: Illustration; days?: number; play?: "loop" | "once" }) {
  return (
    <div className="lg-tour-art" data-art={kind} data-play={play} aria-hidden="true">
      {kind === "queue" &&
        ["3d overdue", "Due today", "Due today"].map((due, i) => (
          <span key={i} className="lg-tour-art-row">
            <span className="lg-tour-art-bar" />
            <span className="lg-tour-art-chip">{due}</span>
          </span>
        ))}

      {kind === "claim" && (
        <>
          <span className="lg-tour-art-label">Fresh leads</span>
          {["Harbor Bikes", "Lumen Circuits", "Northgate Credit Union"].map((name, i) => (
            <span key={name} className="lg-tour-art-row lg-tour-art-lead" data-first={i === 0 || undefined}>
              <span className="lg-tour-art-name">{name}</span>
              {i === 0 ? (
                <span className="lg-tour-art-btn lg-tour-art-claim">
                  <Swap from="Claim" to={`Yours · ${days} ${days === 1 ? "day" : "days"}`} />
                  <Hand />
                </span>
              ) : (
                <span className="lg-tour-art-btn">Claim</span>
              )}
            </span>
          ))}
        </>
      )}

      {kind === "log" && (
        <>
          <span className="lg-tour-art-label">Log outreach · Harbor Bikes</span>
          <span className="lg-tour-art-row">
            <span className="lg-tour-art-chip">3 days</span>
            <span className="lg-tour-art-chip lg-tour-art-pick">7 days</span>
            <span className="lg-tour-art-chip">14 days</span>
          </span>
          <span className="lg-tour-art-field">
            <span className="lg-tour-art-type">Sent our packet and the race schedule.</span>
          </span>
          <span className="lg-tour-art-row">
            <span className="lg-tour-art-btn lg-tour-art-press">Log outreach</span>
          </span>
          <span className="lg-tour-art-note lg-tour-art-ok">Back in your queue in 7 days.</span>
        </>
      )}

      {kind === "board" && (
        <span className="lg-tour-art-cols">
          {[STAGE_LABELS.CONTACTED, STAGE_LABELS.REPLIED, STAGE_LABELS.IN_CONVERSATION].map((label, i) => (
            <span key={label} className="lg-tour-art-col">
              <span className="lg-tour-art-label">{label}</span>
              {/* The card moves from Contacted into the gap in Replied. */}
              {i === 0 && <span className="lg-tour-art-slip lg-tour-art-mover">Harbor Bikes</span>}
              {i === 1 && <span className="lg-tour-art-slip lg-tour-art-gap" />}
              <span className="lg-tour-art-slip" />
              {i !== 1 && <span className="lg-tour-art-slip" />}
            </span>
          ))}
        </span>
      )}

      {kind === "draft" && (
        <>
          <span className="lg-tour-art-cols" data-two="">
            {["Draft 1", "Draft 2"].map((label) => (
              <span key={label} className="lg-tour-art-col">
                <span className="lg-tour-art-label">{label}</span>
                <span className="lg-tour-art-bar lg-tour-art-grow" />
                <span className="lg-tour-art-bar lg-tour-art-grow" />
                <span className="lg-tour-art-bar lg-tour-art-grow" data-short="" />
              </span>
            ))}
          </span>
          <span className="lg-tour-art-note lg-tour-art-ok">Written from your verified facts. Copy one into your email.</span>
        </>
      )}

      {kind === "brief" && (
        <>
          <span className="lg-tour-art-label">Suggested doors</span>
          {["University relations", "Community giving"].map((label) => (
            <span key={label} className="lg-tour-art-row lg-tour-art-in">
              <span className="lg-tour-art-bar" />
              <span className="lg-tour-art-chip">{label}</span>
            </span>
          ))}
          <span className="lg-tour-art-note lg-tour-art-ok">You pick which lines go into notes.</span>
        </>
      )}

      {kind === "check" && (
        <>
          <span className="lg-tour-art-label">Draft 1, checked</span>
          <span className="lg-tour-art-line">
            Our team of <span className="lg-tour-art-flag">40 members</span> races at the spring Grand Prix.
          </span>
          <span className="lg-tour-art-note">1 line to check: &quot;40 members&quot; isn&apos;t on your fact sheet.</span>
        </>
      )}

      {kind === "facts" && (
        <>
          <span className="lg-tour-art-label">sponsorship-packet.pdf, read</span>
          {["42 students on the team", "Raced 6 events last season", "Gold tier: $1,500"].map((fact, i) => (
            <span key={fact} className="lg-tour-art-row lg-tour-art-in">
              <span className="lg-tour-art-name">{fact}</span>
              <span className="lg-tour-art-btn">{i === 0 ? <Swap from="Verify" to="Verified" /> : "Verify"}</span>
            </span>
          ))}
          <span className="lg-tour-art-note lg-tour-art-ok">Drafts use a fact only once you verify it.</span>
        </>
      )}

      {kind === "smart" && (
        <>
          <span className="lg-tour-art-label">Your notes column</span>
          <span className="lg-tour-art-field">
            <span className="lg-tour-art-type">emailed jan 5, said call back in feb</span>
          </span>
          <span className="lg-tour-art-label">Smart import reads</span>
          <span className="lg-tour-art-row">
            <span className="lg-tour-art-chip lg-tour-art-in">{STAGE_LABELS.CONTACTED}</span>
            <span className="lg-tour-art-chip lg-tour-art-in">Follow up Feb 2</span>
          </span>
          <span className="lg-tour-art-note lg-tour-art-ok">You check every row before anything is added.</span>
        </>
      )}

      {kind === "explain" && (
        <>
          <span className="lg-tour-art-label">Explain these numbers</span>
          <span className="lg-tour-art-line lg-tour-art-type">Short intro gets the most replies: 4 of 9 emails.</span>
          <span className="lg-tour-art-line lg-tour-art-type">The long pitch went unanswered all month.</span>
          <span className="lg-tour-art-line lg-tour-art-type">Try Short intro on your next five emails.</span>
          <span className="lg-tour-art-note lg-tour-art-ok">Counted by Coppice, worded by AI.</span>
        </>
      )}

      {kind === "capsule" && (
        <>
          <span className="lg-tour-art-row lg-tour-art-steps">
            {["Who is leaving", "Cards", "Review"].map((label, i) => (
              <span key={label} className="lg-tour-art-chip lg-tour-art-step" data-n={i + 1}>
                {i + 1}. {label}
              </span>
            ))}
          </span>
          {["Harbor Bikes: warm, ask again in March", "Lumen Circuits: gave $500, send photos"].map((card) => (
            <span key={card} className="lg-tour-art-slip lg-tour-art-card lg-tour-art-in">
              {card}
            </span>
          ))}
          <span className="lg-tour-art-note lg-tour-art-ok">You approve each card before officers see it.</span>
        </>
      )}

      {kind === "mcp" && (
        <>
          <span className="lg-tour-art-row">
            <span className="lg-tour-art-switch" />
            <span className="lg-tour-art-name">Allow AI assistants</span>
          </span>
          <span className="lg-tour-art-row lg-tour-art-in">
            <span className="lg-tour-art-chip">Claude</span>
            <span className="lg-tour-art-name">logged outreach for Harbor Bikes</span>
          </span>
          <span className="lg-tour-art-note lg-tour-art-ok">Every change shows the assistant&apos;s name.</span>
        </>
      )}
    </div>
  );
}
