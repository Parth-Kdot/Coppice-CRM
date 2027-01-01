"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Keeps a page that shows what the whole club is doing from going stale. The router keeps a visited
// page for a short while so tabs switch at once (next.config.ts staleTimes), and a tab can sit open all
// day. Either way a teammate may have changed something since, so the page asks for itself again:
//   - when it is drawn from a copy older than DRAWN_MS
//   - when the person comes back to the browser tab and it is older than BACK_MS
//   - while someone is using it, once it is older than IN_USE_MS
// The board and the queue say who holds what, so they pass `watch`: while in use they ask the server
// every WATCH_MS whether any company changed (one small query, lib/claims.ts boardStamp) and are drawn again
// only if one did. Without a change they are drawn again after WATCHED_MS, for what only time changes
// (a claim running out). A hidden browser tab asks nothing.
// The page shows at once and the fresh one replaces it in place; what is typed or open stays. A
// claim is always decided by the server (lib/claims.ts), so an old page can never take one.
//
// `at` is the server's clock when the page was made. The two clocks differ, so the smallest gap seen
// between them stands for "just made".
export const DRAWN_MS = 10_000;
export const BACK_MS = 30_000;
export const IN_USE_MS = 60_000;
export const WATCH_MS = 20_000;
export const WATCHED_MS = 5 * 60_000;
const CHECK_MS = 15_000;

let gap = Number.POSITIVE_INFINITY;
function ageOf(at: number): number {
  const since = Date.now() - at;
  gap = Math.min(gap, since);
  return since - gap;
}

// Whether a fresh page could take something out of the person's hands: a slip being dragged
// (components/ledger/board-drag.ts), or a form with something typed and not sent, which would go with
// its row if a teammate's change moved that. It waits until that is done.
const TEXT_BOXES = 'form textarea, form input:not([type="hidden"], [type="search"], [type="checkbox"], [type="radio"], [type="file"])';
function inHand(): boolean {
  if (document.body.hasAttribute("data-board-dragging")) return true;
  const typed = (el: Element) => (el as HTMLInputElement).value !== (el as HTMLInputElement).defaultValue;
  return [...document.querySelectorAll(TEXT_BOXES)].some(typed);
}

async function stampNow(workspaceId: string): Promise<string | null> {
  try {
    const response = await fetch(`/api/workspaces/${workspaceId}/board-stamp`, { cache: "no-store" });
    return response.ok ? ((await response.json()) as { stamp: string }).stamp : null;
  } catch {
    return null; // Offline, say: asked again next time.
  }
}

export function Freshness({ at, watch }: { at: number; watch?: { workspaceId: string; stamp: string } }) {
  const router = useRouter();
  const workspaceId = watch?.workspaceId;
  const stamp = watch?.stamp;
  useEffect(() => {
    let used = Date.now();
    // Asked for once per copy of the page: the fresh one arrives with a new `at`.
    let asked = false;
    let left = false;
    const refresh = () => {
      if (asked || left || inHand()) return;
      asked = true;
      router.refresh();
    };
    const refreshIf = (limit: number) => {
      if (ageOf(at) >= limit) refresh();
    };
    refreshIf(DRAWN_MS);
    const back = () => {
      if (document.visibilityState === "visible") refreshIf(BACK_MS);
    };
    const use = () => {
      used = Date.now();
    };
    const check = async () => {
      if (asked || document.visibilityState !== "visible" || Date.now() - used >= IN_USE_MS) return;
      if (!workspaceId) return refreshIf(IN_USE_MS);
      if (ageOf(at) >= WATCHED_MS) return refresh();
      const now = await stampNow(workspaceId);
      if (now !== null && now !== stamp) refresh();
    };
    const timer = window.setInterval(() => void check(), workspaceId ? WATCH_MS : CHECK_MS);
    const events = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
    for (const e of events) window.addEventListener(e, use, { passive: true, capture: true });
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      left = true;
      window.clearInterval(timer);
      for (const e of events) window.removeEventListener(e, use, { capture: true });
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [at, router, workspaceId, stamp]);
  return null;
}
