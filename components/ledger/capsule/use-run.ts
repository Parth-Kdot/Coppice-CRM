"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ActionResult } from "@/lib/validation";

// Calls a Time Capsule server action from a button (not a form), keeping whether it is in flight
// and the last refusal, so a step can write the message where the person is looking. The action's
// own revalidation redraws the page; the result is returned for steps that report what happened.
// stop() lets go of a slow call, as useStoppable does (components/ledger/ai-wait.tsx): run() then
// answers null when it comes back.

export const toForm = (fields: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

export function useRun<T>(action: (prev: ActionResult<T> | null, form: FormData) => Promise<ActionResult<T>>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const latest = useRef(0);
  const run = async (fields: Record<string, string>): Promise<ActionResult<T> | null> => {
    const mine = ++latest.current;
    setPending(true);
    setError(null);
    try {
      const result = await action(null, toForm(fields));
      if (mine !== latest.current) return null;
      if (!result.ok) setError(result.error);
      return result;
    } catch {
      if (mine !== latest.current) return null;
      setError("That didn't go through. Check your connection and try again.");
      return null;
    } finally {
      if (mine === latest.current) setPending(false);
    }
  };
  const stop = () => {
    latest.current++;
    setPending(false);
    router.replace(`${window.location.pathname}${window.location.search}${window.location.hash}`, { scroll: false });
  };
  return { run, stop, pending, error, setError };
}

// ActionForm takes an action that returns no data. For an action that does return some (a count
// the margin note doesn't need), this is the same function seen that way: nothing is wrapped.
export const plain = <T>(action: (prev: ActionResult<T> | null, form: FormData) => Promise<ActionResult<T>>) =>
  action as unknown as (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
