"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AI_NOTE } from "./copy";

// The asterisk beside the title of anything that uses AI. Pressing it shows one highlighted line above
// the title; pressing it again, anywhere else, or Escape puts the line away.
export function AiNote() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={root} className="ld-ast">
      <button type="button" className="ld-ast-btn" aria-label="About the AI" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        *
      </button>
      <span id={id} role="note" className="ld-ast-note" hidden={!open}>
        <mark>{AI_NOTE}</mark>
      </span>
    </span>
  );
}
