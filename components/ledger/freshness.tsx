"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Keeps a page that says who holds what from going stale. The router keeps a visited page for a
// short while so tabs switch at once (next.config.ts staleTimes), and a tab can sit open all day.
// Either way a teammate may have claimed a company since, so the page asks for itself again:
//   - when it is drawn from a copy older than DRAWN_MS
//   - when the person comes back to the browser tab and it is older than BACK_MS
//   - while someone is using it, once it is older than IN_USE_MS
// The page shows at once and the fresh one replaces it in place; what is typed or open stays. A
// claim is always decided by the server (lib/claims.ts), so an old page can never take one.
//
// `at` is the server's clock when the page was made. The two clocks differ, so the smallest gap seen
// between them stands for "just made".
export const DRAWN_MS = 10_000;
export const BACK_MS = 30_000;
export const IN_USE_MS = 60_000;
const CHECK_MS = 15_000;

let gap = Number.POSITIVE_INFINITY;
function ageOf(at: number): number {
  const since = Date.now() - at;
  gap = Math.min(gap, since);
  return since - gap;
}

export function Freshness({ at }: { at: number }) {
  const router = useRouter();
  useEffect(() => {
    let used = Date.now();
    // Asked for once per copy of the page: the fresh one arrives with a new `at`.
    let asked = false;
    const refreshIf = (limit: number) => {
      if (asked || ageOf(at) < limit) return;
      // A slip in the hand: wait until it is dropped (components/ledger/board-drag.ts).
      if (document.body.hasAttribute("data-board-dragging")) return;
      asked = true;
      router.refresh();
    };
    refreshIf(DRAWN_MS);
    const back = () => {
      if (document.visibilityState === "visible") refreshIf(BACK_MS);
    };
    const use = () => {
      used = Date.now();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - used < IN_USE_MS) refreshIf(IN_USE_MS);
    }, CHECK_MS);
    const events = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
    for (const e of events) window.addEventListener(e, use, { passive: true, capture: true });
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      window.clearInterval(timer);
      for (const e of events) window.removeEventListener(e, use, { capture: true });
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [at, router]);
  return null;
}
