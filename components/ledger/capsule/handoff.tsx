"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { CalendarRow, HandoffMember, OwnerView } from "@/lib/capsule";
import { focusSoon } from "../focus";
import { Tick } from "../marks";
import { StepCalendar } from "./step-calendar";
import { StepLeaving } from "./step-leaving";
import { StepPublish } from "./step-publish";
import { StepReading } from "./step-reading";
import { StepReview } from "./step-review";
import { useSeen } from "./seen";
import { doneSteps, stepFrom, STEPS, unappliedDates, type StepKey } from "./steps";

// "Hand off to next year's board": six steps an owner walks through, in order or not. The rail names
// them (numbered, with a tick on the ones that are done); only the step in hand is drawn. Each step
// has at most one main button, and Next takes that role once the step's work is done, so one
// button at a time is the main one. Back and Next never lose anything: every step saves as it goes.
// The step is in the address (?step=cards), so a reload, the browser's Back button and a shared link
// all open the same one.

export function Handoff({
  workspaceId,
  year,
  view,
  members,
  calendar,
  today,
  playbook,
  aiReads,
  initialStep,
}: {
  workspaceId: string;
  year: { start: number; label: string };
  view: OwnerView | null;
  members: HandoffMember[];
  calendar: CalendarRow[];
  today: string;
  // The playbook page, drawn on the server.
  playbook: ReactNode;
  // Whether AI can read the notes here: on in this workspace and set up on the server.
  aiReads: boolean;
  initialStep: number;
}) {
  // Review, Playbook, Calendar and Publish all work on the companies Relationship cards finds, so
  // until it has run they are greyed out and say so.
  const cardsAt = STEPS.findIndex((s) => s.key === "cards");
  const blocked = (i: number) => !view && i > cardsAt;
  const param = useSearchParams().get("step");
  // Where the page opened with no step in the address. Kept, so finishing a step's work and the
  // fresh page that follows never moves the owner on by itself.
  const [opened] = useState(initialStep);
  const named = (key: string | null) => {
    const at = stepFrom(key);
    return at === null || blocked(at) ? opened : at;
  };
  const [step, setStep] = useState(() => named(param));
  // Back and Forward change the address; the step follows it.
  const [readParam, setReadParam] = useState(param);
  if (param !== readParam) {
    setReadParam(param);
    setStep(named(param));
  }
  const [seen, mark] = useSeen(workspaceId, year.start);
  const locked = view?.report.status === "PUBLISHED";
  const leavingWithClaims = members.some((m) => m.departingAt && m.claims > 0);

  const done = doneSteps({ view, members, calendar, seen });
  // Whether the step's own work is finished, so Next is the main button.
  const ready: Record<StepKey, boolean> = {
    leaving: !leavingWithClaims,
    cards: !!view && view.chunks.next === null,
    review: !!view && view.counts.pending === 0,
    playbook: true,
    calendar: unappliedDates(calendar) === 0,
    publish: true,
  };
  const current = STEPS[step];
  const go = (to: number) => {
    const next = Math.min(STEPS.length - 1, Math.max(0, to));
    if (blocked(next) || next === step) return;
    // Looking is all these two ask for, so moving on from one is what finishes it.
    if (current.key === "leaving" || current.key === "playbook") mark(current.key);
    setStep(next);
    const url = new URL(window.location.href);
    url.searchParams.set("step", STEPS[next].key);
    window.history.pushState(null, "", url);
  };
  // Back and Next swap the step under them (and Back goes away on the first step), so focus moves
  // to the new step's heading instead of falling to the page and its "Skip to content" link.
  const turn = (to: number) => {
    const next = Math.min(STEPS.length - 1, Math.max(0, to));
    if (blocked(next)) return;
    go(next);
    const key = STEPS[next].key;
    focusSoon(() => {
      const box = document.querySelector<HTMLElement>(`.lg-cap-step[data-step="${key}"]`);
      return box?.querySelector<HTMLElement>(".lg-cap-steph") ?? box;
    });
  };

  return (
    <div className="lg-cap-handoff" data-tour="capsule-handoff">
      <nav aria-label="Handoff steps">
        <ol className="lg-cap-steps">
          {STEPS.map((s, i) => (
            <li key={s.key} data-state={i === step ? "now" : done[s.key] ? "done" : blocked(i) ? "blocked" : undefined}>
              <button
                type="button"
                className="lg-cap-stepbtn"
                aria-current={i === step ? "step" : undefined}
                aria-disabled={blocked(i) || undefined}
                aria-describedby={blocked(i) ? "cap-steps-blocked" : undefined}
                onClick={() => go(i)}
              >
                <span className="lg-cap-stepnum lg-num" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="lg-cap-steplabel">{s.label}</span>
                {done[s.key] && i !== step && <Tick size={14} auto={false} className="lg-tick-draw" />}
                {done[s.key] && <span className="lg-sr">, done</span>}
              </button>
            </li>
          ))}
        </ol>
        <p className="lg-cap-stepof lg-hint" aria-hidden="true">
          Step {step + 1} of {STEPS.length}: {current.label}
        </p>
        {!view && (
          <p id="cap-steps-blocked" className="lg-hint lg-cap-blocked">
            Finish Relationship cards first. The steps after it use the companies it finds.
          </p>
        )}
      </nav>

      {locked && current.key !== "publish" && (
        <p className="lg-cap-locked" role="status">
          This handoff is published, so it is read-only. Unpublish it on the last step to change anything.
        </p>
      )}

      <div className="lg-cap-step" key={current.key} data-step={current.key}>
        {current.key === "leaving" && <StepLeaving workspaceId={workspaceId} members={members} />}
        {current.key === "cards" && <StepReading workspaceId={workspaceId} year={year} view={view} aiReads={aiReads} locked={!!locked} />}
        {current.key === "review" && <StepReview workspaceId={workspaceId} view={view} locked={!!locked} />}
        {current.key === "playbook" && (
          <div>
            <h3 className="lg-cap-steph">The playbook</h3>
            <p className="lg-muted lg-cap-stepsub">One page of what worked this year, made from the numbers in Stats and the year&apos;s outreach. No AI wrote it. It goes into the capsule as it is.</p>
            {playbook}
          </div>
        )}
        {current.key === "calendar" && <StepCalendar workspaceId={workspaceId} view={view} rows={calendar} today={today} locked={!!locked} noDates={seen.has("no-dates")} onNoDates={(on) => mark("no-dates", on)} />}
        {current.key === "publish" && <StepPublish workspaceId={workspaceId} year={year} view={view} members={members} calendar={calendar} />}
      </div>

      <div className="lg-cap-stepnav">
        {step > 0 ? (
          <button type="button" className="lg-btn" onClick={() => turn(step - 1)}>
            Back
          </button>
        ) : (
          <span />
        )}
        {step < STEPS.length - 1 && !blocked(step + 1) && (
          <button id="cap-next" type="button" className={`lg-btn ${ready[current.key] ? "lg-btn-primary" : ""}`} onClick={() => turn(step + 1)}>
            Next: {STEPS[step + 1].label}
          </button>
        )}
      </div>
    </div>
  );
}
