"use client";

import type { Rated } from "@/lib/stats-math";

// The small bars drawn inside server-rendered pages. SVG attributes carry the widths, so the strict style
// policy holds, and they live in a client module for the same reason as the icons (icons.tsx): an
// <svg> written in a server component can arrive in pieces, which React holds with an inline style.

type Bar = { x?: number; width: number; height: number; rx?: number; className: string; "data-stage"?: string };

export function Bars({ className, viewBox, bars }: { className: string; viewBox: string; bars: Bar[] }) {
  return (
    <svg className={className} viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {bars.map((bar) => (
        <rect key={bar.className + (bar["data-stage"] ?? "")} y="0" {...bar} />
      ))}
    </svg>
  );
}

// The likely range on a 0 to 100% rule: a bar from low to high and a tick at the rate.
export function RangeBar({ stat }: { stat: Rated }) {
  if (!stat.interval || stat.rate === null) return null;
  const x = (v: number) => Math.round(v * 1000) / 10;
  return (
    <svg
      className="lg-rangebar"
      viewBox="0 0 100 12"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      data-rated={stat.status === "rated" || undefined}
    >
      <line x1="0" y1="6" x2="100" y2="6" className="lg-rangebar-rule" />
      <line x1="50" y1="3" x2="50" y2="9" className="lg-rangebar-mid" />
      <rect x={x(stat.interval.low)} y="3" width={Math.max(0.8, x(stat.interval.high) - x(stat.interval.low))} height="6" className="lg-rangebar-band" />
      <line x1={x(stat.rate)} y1="0" x2={x(stat.rate)} y2="12" className="lg-rangebar-tick" />
    </svg>
  );
}

// A one-path mark on a 24 px grid (an agent's logo).
export function PathMark({ className, path }: { className: string; path: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <path d={path} fill="currentColor" />
    </svg>
  );
}
