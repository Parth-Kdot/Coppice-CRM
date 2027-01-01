"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Seen } from "./steps";

// The handoff steps an owner has been through that leave no record of their own (./steps.ts, Seen),
// one list per workspace and board year, in this browser. Nothing but the step names is kept, and it
// only draws the ticks: no step depends on it.

const CHANGED = "lg-cap-seen";
const KNOWN: readonly string[] = ["leaving", "playbook", "no-dates"] satisfies Seen[];

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
};

// With storage blocked, the ticks last as long as the page.
const memory = new Map<string, string>();
function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}

export function useSeen(workspaceId: string, year: number): [ReadonlySet<Seen>, (what: Seen, on?: boolean) => void] {
  const key = `lg-cap-seen:${workspaceId}:${year}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => "",
  );
  const seen = useMemo(() => new Set(raw.split(",").filter((s): s is Seen => KNOWN.includes(s))), [raw]);
  const mark = useCallback(
    (what: Seen, on = true) => {
      const next = new Set(read(key).split(",").filter(Boolean));
      if (next.has(what) === on) return;
      if (on) next.add(what);
      else next.delete(what);
      const value = [...next].join(",");
      memory.set(key, value);
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Storage blocked: memory holds it.
      }
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );
  return [seen, mark];
}
