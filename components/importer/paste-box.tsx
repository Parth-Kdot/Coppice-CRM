"use client";

import { useId, useState } from "react";
import { Disclosure } from "@/components/ledger/disclosure";

// For a phone or a locked-down school laptop with no file to pick: copy the cells in Google Sheets
// or Excel and paste them here. Sheets copies tab-separated text, which the importer reads like a
// CSV (lib/csv.ts parseCsv detects the separator). The text becomes a file in the browser and goes
// through exactly the same checks and preview as a chosen file.
export function PasteBox({ disabled, onUse }: { disabled: boolean; onUse: (text: string) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  return (
    <Disclosure variant="inline" summary="Or paste from Google Sheets or Excel" className="mt-3">
      <label htmlFor={id} className="lg-hint">
        Select the cells, header row included, copy them, and paste here.
      </label>
      <textarea id={id} className="lg-input lg-textarea mt-2" rows={6} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <button type="button" className="lg-btn lg-btn-sm mt-2" disabled={disabled || text.trim() === ""} onClick={() => onUse(text)}>
        Use pasted cells
      </button>
    </Disclosure>
  );
}
