"use client";

import { useEffect, useState } from "react";
import { useNotify } from "./providers";

// A value shown in monospace with a Copy button beside it (the connector address in Settings). The
// button says "Copied" for a moment; if the browser refuses the clipboard, a note says to select the
// text instead, which a click on the value does in one go (user-select: all).
export function CopyField({
  value,
  label,
  dataTour,
  copiedMessage = "Address copied. Paste it into your assistant as a custom connector.",
  code = false,
}: {
  value: string;
  label: string;
  dataTour?: string;
  copiedMessage?: string;
  // A command: kept on one line, scrolling sideways when it is wider than the box.
  code?: boolean;
}) {
  const notify = useNotify();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      notify(copiedMessage);
    } catch {
      notify(`Could not copy. Select the ${code ? "command" : "address"} and copy it yourself.`, "error");
    }
  };

  return (
    <div className="lg-copyfield" data-code={code || undefined}>
      <code className="lg-copyfield-value" aria-label={label}>
        {value}
      </code>
      <button type="button" className="lg-btn lg-btn-sm lg-copyfield-btn" onClick={copy} data-tour={dataTour} aria-live="polite" aria-label={copied ? undefined : `Copy ${label.toLowerCase()}`}>
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
