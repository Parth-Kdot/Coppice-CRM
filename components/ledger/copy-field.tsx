"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Tick } from "./marks";
import { useNotify } from "./providers";

// Every Copy button's label: its own words, and for two seconds after a copy a tick with "Copied".
// Both sit in the same cell (settings.css), so the button keeps its width and nothing beside it
// moves. The button itself is the confirmation: no margin note repeats it.
export function CopyLabel({ copied, children }: { copied: boolean; children: ReactNode }) {
  return (
    <span className="lg-copylabel" data-copied={copied || undefined}>
      <span className="lg-copylabel-idle" aria-hidden={copied || undefined}>
        {children}
      </span>
      <span className="lg-copylabel-done" aria-hidden={!copied || undefined}>
        <Tick size={14} auto={false} className="lg-tick-draw" />
        Copied
      </span>
    </span>
  );
}

// The two-second "Copied" state of a Copy button.
export function useCopied(): [boolean, (ok: boolean) => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return [copied, setCopied];
}

// A value shown in monospace with a Copy button beside it (the connector address in Settings). The
// button says "Copied" for a moment; if the browser refuses the clipboard, a note says to select the
// text instead, which a click on the value does in one go (user-select: all).
export function CopyField({
  value,
  label,
  dataTour,
  code = false,
}: {
  value: string;
  label: string;
  dataTour?: string;
  // A command: wraps at spaces inside its box, so the whole of it is always readable.
  code?: boolean;
}) {
  const notify = useNotify();
  const [copied, setCopied] = useCopied();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      notify(`Could not copy. Select the ${code ? "command" : "address"} and copy it yourself.`, "error");
    }
  };

  return (
    <div className="lg-copyfield" data-code={code || undefined}>
      <code className="lg-copyfield-value" aria-label={label}>
        {value}
      </code>
      <button type="button" className="lg-btn lg-btn-sm lg-copyfield-btn" onClick={copy} data-tour={dataTour} aria-label={`Copy ${label.toLowerCase()}`}>
        <CopyLabel copied={copied}>Copy</CopyLabel>
      </button>
      <span className="lg-sr" role="status">
        {copied ? `${label} copied.` : ""}
      </span>
    </div>
  );
}

// A Copy button on its own, for a value printed elsewhere (a client tile's address or command).
export function CopyButton({ value, label, children = "Copy", className = "", dataTour }: { value: string; label: string; children?: ReactNode; className?: string; dataTour?: string }) {
  const notify = useNotify();
  const [copied, setCopied] = useCopied();
  return (
    <>
      <button
        type="button"
        className={`lg-btn lg-btn-sm ${className}`}
        data-tour={dataTour}
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            notify(`Could not copy. Select the ${label.toLowerCase()} and copy it yourself.`, "error");
          }
        }}
      >
        <CopyLabel copied={copied}>{children}</CopyLabel>
      </button>
      <span className="lg-sr" role="status">
        {copied ? `${label} copied.` : ""}
      </span>
    </>
  );
}
