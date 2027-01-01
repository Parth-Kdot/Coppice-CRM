"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/lib/validation";
import { QuillWait } from "./marks";

// Waiting for AI: what is happening, in words that change as the wait gets long, and a way out.
//
// useStoppable runs a server action the way useActionState does, with a stop(). It is kept out of
// React's transitions on purpose: a transition that waits on a slow action holds back every other
// transition on the page, page changes included.

const OFFLINE = "Coppice couldn't reach the server. Check your connection and try again.";

type Action<T> = (prev: ActionResult<T> | null, form: FormData) => Promise<ActionResult<T>>;

export function useStoppable<T>(action: Action<T>) {
  const router = useRouter();
  const [state, setState] = useState<ActionResult<T> | null>(null);
  const [pending, setPending] = useState(false);
  const [stopped, setStopped] = useState(false);
  const run = useRef(0);

  const start = async (form: FormData) => {
    const mine = ++run.current;
    setPending(true);
    setStopped(false);
    // The last refusal goes; the last good result stays on screen while the next one is made.
    setState((s) => (s?.ok ? s : null));
    let result: ActionResult<T>;
    try {
      result = await action(state, form);
    } catch (error) {
      if (mine !== run.current) return;
      // A redirect (signed out meanwhile) belongs to Next.js, which catches it while rendering.
      setState(() => {
        unstable_rethrow(error);
        return { ok: false, error: OFFLINE };
      });
      setPending(false);
      return;
    }
    if (mine !== run.current) return;
    setState(result);
    setPending(false);
  };

  // The server may still finish, and its result is saved and drawn when it does. Next.js runs one
  // tab's server actions in a line, and a page change goes ahead of the one it is waiting on, so
  // opening this same page again is what lets Claim or Log outreach run now.
  const stop = () => {
    run.current++;
    setPending(false);
    setStopped(true);
    router.replace(`${window.location.pathname}${window.location.search}${window.location.hash}`, { scroll: false });
  };

  return { state, pending, stopped, start, stop };
}

// What the line says from each number of seconds on.
export type WaitStep = { from: number; say: string };
export const waitLine = (steps: readonly WaitStep[], seconds: number) => steps.findLast((s) => s.from <= seconds)?.say ?? "";

export function AiWait({ steps, onStop, stopLabel = "Stop waiting" }: { steps: readonly WaitStep[]; onStop?: () => void; stopLabel?: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const begun = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - begun) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="lg-aiwait">
      <QuillWait label={waitLine(steps, seconds)} />
      {onStop && (
        <button type="button" className="lg-btn lg-btn-sm" onClick={onStop}>
          {stopLabel}
        </button>
      )}
    </div>
  );
}
