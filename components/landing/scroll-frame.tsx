"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// A frame whose picture may be wider than it is. While it is, the frame takes focus so the arrow keys
// can scroll it; where everything fits (a desktop), it is no Tab stop.
export function ScrollFrame({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={frame} className={className} role="region" aria-label={label} tabIndex={scrolls ? 0 : undefined}>
      {children}
    </div>
  );
}
