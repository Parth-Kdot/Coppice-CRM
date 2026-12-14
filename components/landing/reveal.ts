"use client";

import { useEffect, type RefObject } from "react";
import { REDUCED_MOTION } from "./motion";

// A light reveal for a few key objects: elements with .ld-reveal fade in once they scroll into view.
// The hidden state only applies after this runs (data-js on the root), so without script or with
// reduced motion everything is simply there.
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia(REDUCED_MOTION).matches) return;
    const targets = Array.from(el.querySelectorAll<HTMLElement>(".ld-reveal"));
    if (targets.length === 0 || !("IntersectionObserver" in window)) return;
    el.setAttribute("data-js", "on");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        }
      },
      // Starts a little before the object reaches the window, so a reader scrolling at normal speed
      // never passes an empty frame waiting for its contents.
      { rootMargin: "0px 0px 15% 0px", threshold: 0 },
    );
    targets.forEach((t) => io.observe(t));
    return () => {
      io.disconnect();
      el.removeAttribute("data-js");
    };
  }, [root]);
}
