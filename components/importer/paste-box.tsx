"use client";

import { useId, useState } from "react";
import { Disclosure } from "@/components/ledger/disclosure";

// The pasted cells become a file with this name, so they go through the same checks as a chosen one.
// The page calls it "Pasted cells" (components/importer/importer.tsx).
export const PASTED_FILE_NAME = "pasted-cells.csv";

// Beside the file button: copy the cells in Google Sheets or Excel and paste them here, with no file
// to export (a phone or a locked-down school laptop often can't). Sheets and Excel copy tab-separated
// text, which lib/csv-rows.ts reads.
export function PasteBox({ disabled, onUse }: { disabled: boolean; onUse: (text: string) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  return (
    <Disclosure variant="inline" summary="Or paste the cells instead" className="lg-paste">
      <label htmlFor={id} className="lg-hint">
        In Sheets or Excel, select the cells with their header row, copy them, and paste here.
      </label>
      <textarea id={id} className="lg-input lg-textarea mt-2" rows={6} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <button type="button" className="lg-btn lg-btn-sm mt-2" disabled={disabled || text.trim() === ""} onClick={() => onUse(text)}>
        Use pasted cells
      </button>
    </Disclosure>
  );
}
