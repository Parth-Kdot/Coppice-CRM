"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { formatCount } from "@/lib/format";

// The importer's summary, stuck at the top while the review scrolls: one line saying what the
// import will do as the choices stand, and the one Import button. When nothing can be imported the
// line says why and there is no button. Possible duplicates nobody has decided yet get their own
// line saying what happens to them if the person imports now (skipped, the suggested choice),
// with a link to review them, so the suggestion is never applied silently. On a phone the line
// wraps; every count stays.

export function ImportSummary({
  importing,
  skipping,
  skippingDuplicates = false,
  toReview,
  undecidedSkips,
  errored,
  zeroReason,
  hold = null,
  onHold,
  onJump,
  onImport,
  disabled,
  pending,
}: {
  importing: number;
  skipping: number;
  // Every skipped row is a possible duplicate, so the line can say "skipped as duplicates".
  skippingDuplicates?: boolean;
  toReview: number;
  // Rows in groups not decided yet that the suggested choice skips.
  undecidedSkips: number;
  errored: number;
  // Why nothing can be imported, when importing is 0.
  zeroReason: string;
  // Something the person must do in the review before importing (tick the Committed and Declined line).
  hold?: ReactNode;
  // Pressing Import while something holds it: bring that something into view instead of doing nothing.
  onHold?: () => void;
  onJump: (() => void) | null;
  onImport: () => void;
  disabled: boolean;
  pending: boolean;
}) {
  // What the review scrolls to sits under the bar (scroll-margin in import.css), so the room the bar
  // takes is measured and kept up to date.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = bar.current;
    const host = el?.closest<HTMLElement>(".lg-importer");
    if (!el || !host) return;
    const measure = () => host.style.setProperty("--importbar-room", `${Math.ceil(el.getBoundingClientRect().height) + 12}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      host.style.removeProperty("--importbar-room");
    };
  }, []);

  const companies = importing === 1 ? "company" : "companies";
  const parts = [
    `${formatCount(importing)} will be added`,
    ...(skipping > 0 ? [`${formatCount(skipping)} skipped${skippingDuplicates ? " as duplicates" : ""}`] : []),
    ...(errored > 0 ? [`${formatCount(errored)} can't be imported`] : []),
  ];
  const line = parts.length === 1 ? `${parts[0]}.` : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}.`;
  // Counted in groups, like the "Possible duplicates" heading below, so the two numbers always agree.
  const groups = `${formatCount(toReview)} possible ${toReview === 1 ? "duplicate" : "duplicates"}`;
  const undecided =
    toReview === 0
      ? null
      : undecidedSkips > 0
        ? `${groups} still ${toReview === 1 ? "needs" : "need"} a decision. Until you decide, those rows are skipped.`
        : `${groups} not checked yet. Until you decide, ${toReview === 1 ? "it imports" : "they import"} as shown.`;

  return (
    <section className="lg-importbar" aria-label="Import summary" ref={bar}>
      {importing === 0 ? (
        <p className="lg-importbar-line" role="status">
          {zeroReason}
        </p>
      ) : (
        <>
          <p className="lg-importbar-line" role="status">
            {line}
          </p>
          <button
            type="button"
            className="lg-btn lg-btn-primary lg-btn-sm"
            disabled={disabled}
            // Held, the button stays pressable (it looks muted): a press shows what is holding it.
            aria-disabled={hold ? true : undefined}
            data-held={hold ? "" : undefined}
            onClick={hold ? onHold : onImport}
            data-tour="import-submit"
          >
            {pending ? (
              "Working..."
            ) : (
              <span>
                Import {formatCount(importing)} {companies}
              </span>
            )}
          </button>
          {hold ? <p className="lg-importbar-undecided">{hold}</p> : null}
          {undecided && (
            <p className="lg-importbar-undecided">
              <span>{undecided}</span>{" "}
              {onJump && (
                <button type="button" className="lg-linkbtn" onClick={onJump}>
                  Review {toReview === 1 ? "it" : `${formatCount(toReview)} groups`}
                </button>
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
