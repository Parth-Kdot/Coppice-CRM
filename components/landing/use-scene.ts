"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { REDUCED_MOTION } from "./motion";

// Plays a small scene while it is on screen: `holds` is how long each step stays, in milliseconds. The
// component draws the step it is given and CSS moves between them. The scene waits at its first step
// until its middle reaches the window, plays `plays` times, then rests on its last step, so nothing on
// the page moves forever. The server, a visitor without script and one who asked for less motion all
// get the resting step. `jump` is for the scene's own buttons: it plays from one step to another and
// stays there, so what a visitor picked is what they keep looking at.
export function useScene(root: RefObject<HTMLElement | null>, holds: readonly number[], plays = 3) {
  const last = holds.length - 1;
  const [step, setStep] = useState(last);
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(plays);
  const [stop, setStop] = useState<number | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia(REDUCED_MOTION).matches) return;
    // The first report comes at once: a scene that isn't on screen yet goes back to its first step, unseen.
    let first = true;
    const inside = new IntersectionObserver(
      ([entry]) => {
        if (first && !entry.isIntersecting) setStep(0);
        first = false;
        setRunning(entry.isIntersecting);
      },
      { rootMargin: "-30% 0px -30% 0px" },
    );
    inside.observe(el);
    return () => inside.disconnect();
  }, [root]);

  useEffect(() => {
    const done = stop === null ? step === last && left <= 1 : step === stop;
    if (!running || done) return;
    const timer = window.setTimeout(() => {
      if (step === last) setLeft((n) => n - 1);
      setStep(step === last ? 0 : step + 1);
    }, holds[step]);
    return () => window.clearTimeout(timer);
  }, [running, step, left, stop, last, holds]);

  const jump = useCallback((from: number, to: number) => {
    setStop(to);
    setStep(window.matchMedia(REDUCED_MOTION).matches ? to : from);
  }, []);
  return { step, jump, running };
}
