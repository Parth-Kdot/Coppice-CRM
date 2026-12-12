"use client";

import { useEffect, useRef } from "react";
import { AGENT_ICON_PATHS } from "./agent-icons";

type Agent = { readonly id: string; readonly name: string };

// How far, in pixels, the magnification reaches from the pointer, and how big the mark under it
// gets. Marks outside the reach shrink a little while the pointer is on the row, so the one you
// point at stands out.
const REACH = 200;
const PEAK = 1.55;
const REST = 0.88;

// The agents row as a Mac-style dock: while the pointer is anywhere over the row, gaps included,
// each mark scales by its distance from the pointer, so the bulge follows the pointer smoothly.
// The scale goes into a CSS custom property through the CSSOM (allowed by the strict style-src
// policy, unlike a style attribute). With reduced motion, or on touch, nothing moves.
export function AgentDock({ agents }: { agents: readonly Agent[] }) {
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference) and (hover: hover)");
    const marks = Array.from(el.querySelectorAll<HTMLElement>(".ld-proof-circle"));
    let frame = 0;
    let pointerX: number | null = null;

    const paint = () => {
      frame = 0;
      for (const mark of marks) {
        if (pointerX === null) {
          mark.style.removeProperty("--dock");
          continue;
        }
        const box = mark.getBoundingClientRect();
        // Measure from the mark's resting center: its box grows when scaled, its center does not.
        const distance = Math.abs(pointerX - (box.left + box.width / 2));
        const t = Math.max(0, 1 - distance / REACH);
        // A smooth bell (cosine) from REST at the edge of the reach to PEAK under the pointer.
        const scale = REST + (PEAK - REST) * (0.5 - 0.5 * Math.cos(Math.PI * t));
        mark.style.setProperty("--dock", scale.toFixed(3));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onMove = (event: PointerEvent) => {
      if (!motion.matches || event.pointerType !== "mouse") return;
      pointerX = event.clientX;
      schedule();
    };
    const onLeave = () => {
      pointerX = null;
      schedule();
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <ul ref={list} className="ld-proof-icons">
      {agents.map((agent) => (
        <li key={agent.id} className="ld-proof-agent">
          <span className="ld-proof-circle">
            {AGENT_ICON_PATHS[agent.id] ? (
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d={AGENT_ICON_PATHS[agent.id]} />
              </svg>
            ) : (
              <span className="ld-proof-initial" aria-hidden="true">
                {agent.name.charAt(0)}
              </span>
            )}
          </span>
          <span className="ld-proof-name">{agent.name}</span>
        </li>
      ))}
    </ul>
  );
}
