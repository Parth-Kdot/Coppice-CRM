"use client";

import { useEffect } from "react";
import { setupGsap } from "@/components/landing/motion";

// Agent mode, shown in place after the landing page's blackout, is printed rather than faded in:
// every line (a heading, a connection detail, one tool) appears whole, one after another, the way a
// terminal prints a parsed file. As each tool lands its name flashes inverted for a moment, and the
// count in the headline climbs to the total. Lines start hidden (.ag-parse .ag-line in agent.css),
// so nothing shows before its turn. The /agent page itself renders without this, fully visible.
export function AgentParse() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".ag-parse");
    if (!root) return;
    const { gsap } = setupGsap();
    const lines = Array.from(root.querySelectorAll<HTMLElement>(".ag-line"));
    const count = root.querySelector<HTMLElement>(".ag-count");
    const total = root.querySelectorAll(".ag-tool").length;
    let seen = 0;
    if (count) count.textContent = "0";

    // Lines the reader can see print at a readable pace; once printing passes the bottom of the
    // window, the rest arrive quickly, since nobody is watching them.
    const fold = window.innerHeight;
    const tl = gsap.timeline();
    let at = 0;
    for (const line of lines) {
      const visible = line.getBoundingClientRect().top < fold;
      tl.call(
        () => {
          line.classList.add("ag-printed");
          if (line.classList.contains("ag-tool")) {
            seen += 1;
            if (count) count.textContent = String(seen);
            line.classList.add("ag-reading");
            gsap.delayedCall(0.14, () => line.classList.remove("ag-reading"));
          }
        },
        [],
        at,
      );
      at += visible ? (line.classList.contains("ag-tool") ? 0.06 : 0.09) : 0.012;
    }
    tl.call(() => {
      if (count) count.textContent = String(total);
    });
    return () => {
      tl.kill();
      for (const line of lines) line.classList.add("ag-printed");
      if (count) count.textContent = String(total);
    };
  }, []);
  return null;
}
