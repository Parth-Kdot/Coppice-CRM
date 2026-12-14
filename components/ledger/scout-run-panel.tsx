"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type RefObject } from "react";
import { focusSoon } from "@/components/ledger/focus";
import { AiDraftIcon } from "@/components/ledger/icons";
import { QuillWait } from "@/components/ledger/marks";
import { ErrorLine } from "@/components/ledger/shared";
import { LANE_LABELS, SCOUT_PAGES_MAX, type ProspectLaneName } from "@/lib/limits";
import type { ActionResult } from "@/lib/validation";

// The owner's half of Find prospects: pick up to four Scout pages and start a run. After a run,
// focus moves to the suggestions list's heading (listRef) or back to the button when it was refused.
export type ScoutPageChoice = { id: string; label: string; lane: ProspectLaneName; url: string };

type Props<R> = {
  workspaceId: string;
  scoutPages: ScoutPageChoice[];
  runsLeft: number;
  callsLeft: number;
  start: (prev: ActionResult<R> | null, form: FormData) => Promise<ActionResult<R>>;
  listRef: RefObject<HTMLElement | null>;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function RunPanel<R>({ workspaceId, scoutPages, runsLeft, callsLeft, start, listRef }: Props<R>) {
  const id = useId();
  const [state, startAction, pending] = useActionState(start, null);
  const [picked, setPicked] = useState(() => new Set(scoutPages.slice(0, SCOUT_PAGES_MAX).map((p) => p.id)));
  const runButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!state || document.activeElement !== document.body) return;
    focusSoon(state.ok ? () => listRef.current?.querySelector<HTMLElement>("h2") ?? null : runButton.current);
  }, [state, listRef]);

  const toggle = (pageId: string, on: boolean) =>
    setPicked((now) => {
      const next = new Set(now);
      if (on) next.add(pageId);
      else next.delete(pageId);
      return next;
    });
  const blocked = runsLeft <= 0 || callsLeft < 1;

  return (
    <section className="lg-draftpanel lg-scout" aria-labelledby={`${id}-run`}>
      <div className="lg-draft-head">
        <h2 id={`${id}-run`} className="lg-h2">
          Look on Scout pages
        </h2>
        <p className="lg-hint">
          Coppice reads only pages you marked for Scout in Settings, masks emails and phone numbers, and asks Google&apos;s AI which
          organizations they name. Uses one AI credit per run. {plural(runsLeft, "run", "runs")} left for you today.
        </p>
      </div>
      {scoutPages.length === 0 ? (
        // One span, so the grid lg-draftoff lays out keeps the sentence and its link on one line.
        <p className="lg-draftoff">
          <span>
            No Scout pages yet. In{" "}
            <Link href={`/${workspaceId}/settings#research-sources`} className="lg-link">
              Settings
            </Link>
            , give a research page a lane, such as another club&apos;s sponsor page.
          </span>
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => startAction(data));
          }}
          className="lg-briefform"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <fieldset className="lg-chipset">
            <legend className="lg-label">
              Scout pages to read ({picked.size} of up to {SCOUT_PAGES_MAX})
            </legend>
            <div className="lg-chips">
              {scoutPages.map((p) => (
                <label key={p.id} className="lg-chipx" title={p.url}>
                  <input
                    type="checkbox"
                    name="sourceId"
                    value={p.id}
                    checked={picked.has(p.id)}
                    disabled={!picked.has(p.id) && picked.size >= SCOUT_PAGES_MAX}
                    onChange={(e) => toggle(p.id, e.target.checked)}
                  />
                  <span>
                    {p.label} <small className="lg-scout-chiplane">({LANE_LABELS[p.lane]})</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="lg-draftgo">
            <button ref={runButton} type="submit" disabled={pending || picked.size === 0 || blocked} className="lg-btn lg-btn-primary">
              <AiDraftIcon size={18} />
              {pending ? "Reading... (up to a few minutes)" : "Look for prospects"}
            </button>
          </div>
          {callsLeft < 1 && <ErrorLine>This workspace has no AI credits left for the last 30 days. An owner can raise the limit in Settings.</ErrorLine>}
          {state && !state.ok && <ErrorLine>{state.error}</ErrorLine>}
        </form>
      )}
      {pending && <QuillWait label="Reading the pages, then checking every name against them. This takes up to a few minutes." />}
    </section>
  );
}
