"use client";

import { useState } from "react";
import type { ImportPreview } from "@/lib/csv";

// Step 2's first line when the column names aren't on row 1: which row they were read from, what was
// above it (never imported), and a way to point at another row. When most columns had no name the
// list is open from the start and the import waits for an answer (components/importer/importer.tsx).

export const HEADER_ROW_ID = "imp-header-row";

// Shown when there is something to say: rows above the names, a doubtful guess, or a row chosen by hand.
const worthSaying = (view: ImportPreview) => view.headerRow > 1 || view.headerUnsure || view.nameAssumed || view.mapping.headerRow !== undefined;

export function HeaderRow({ view, disabled, onPick }: { view: ImportPreview; disabled: boolean; onPick: (row: number) => void }) {
  const [open, setOpen] = useState(false);
  if (!worthSaying(view)) return null;
  const shown = open || view.headerUnsure;
  const above = view.above.length;
  return (
    <div className="lg-imphead" id={HEADER_ROW_ID} tabIndex={-1}>
      <p>
        {view.headerUnsure ? (
          <strong>Which row has your column names?</strong>
        ) : (
          <>
            Column names read from row {view.headerRow}.{" "}
            {above > 0 && (
              <>
                Not imported from above it: <span className="lg-wrap-any">“{view.above.join(" / ")}”</span>.{" "}
              </>
            )}
            <button type="button" className="lg-linkbtn" aria-expanded={shown} onClick={() => setOpen(!open)}>
              {open ? "Keep this row" : "Choose another row"}
            </button>
          </>
        )}
      </p>
      {shown && (
        <ol className="lg-imphead-rows">
          {view.top.map((r) => (
            <li key={r.row}>
              <button
                type="button"
                className="lg-imphead-row"
                disabled={disabled}
                aria-pressed={!view.headerUnsure && r.row === view.headerRow}
                onClick={() => {
                  setOpen(false);
                  if (view.headerUnsure || r.row !== view.headerRow) onPick(r.row);
                }}
              >
                <span className="lg-imphead-n">Row {r.row}</span>
                <span className="lg-imphead-cells">{r.cells.filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
