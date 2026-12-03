"use client";

import { useEffect, useRef } from "react";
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
  toReview,
  undecidedSkips,
  errored,
  zeroReason,
  hold = null,
  onJump,
  onImport,
  disabled,
  pending,
}: {
  importing: number;
  skipping: number;
  toReview: number;
  // Rows in groups not decided yet that the suggested choice skips.
  undecidedSkips: number;
  errored: number;
  // Why nothing can be imported, when importing is 0.
  zeroReason: string;
  // Something the person must do in the review before importing (tick the Committed and Declined line).
  hold?: string | null;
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
    `Importing ${formatCount(importing)}`,
    ...(skipping > 0 ? [`Skipping ${formatCount(skipping)}`] : []),
    ...(errored > 0 ? [`${formatCount(errored)} with problems`] : []),
  ];
  // Counted in groups, like the "Possible duplicates" heading below, so the two numbers always agree;
  // the rows a group's suggestion skips are said after.
  const groups = `${formatCount(toReview)} ${toReview === 1 ? "group" : "groups"} of possible duplicates`;
  const undecided =
    toReview === 0
      ? null
      : undecidedSkips > 0
        ? `${groups} not decided yet: we'll skip ${formatCount(undecidedSkips)} ${undecidedSkips === 1 ? "row" : "rows"} in ${toReview === 1 ? "it" : "them"} unless you choose to import.`
        : `${groups} not confirmed yet: imported as shown.`;

  return (
    <section className="lg-importbar" aria-label="Import summary" ref={bar}>
      {importing === 0 ? (
        <p className="lg-importbar-line" role="status">
          {zeroReason}
        </p>
      ) : (
        <>
          <p className="lg-importbar-line" role="status">
            {parts.join(" · ")}
          </p>
          <button type="button" className="lg-btn lg-btn-primary lg-btn-sm" disabled={disabled || hold !== null} onClick={onImport} data-tour="import-submit">
            {pending ? (
              "Working..."
            ) : (
              <span>
                Import {formatCount(importing)}
                <span className="lg-importbar-long"> {companies}</span>
              </span>
            )}
          </button>
          {hold && <p className="lg-importbar-undecided">{hold}</p>}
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
