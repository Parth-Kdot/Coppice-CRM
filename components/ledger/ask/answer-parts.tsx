"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AiRefusal } from "@/components/ledger/ai-refusal";
import { Disclosure } from "@/components/ledger/disclosure";
import { CloseIcon } from "@/components/ledger/icons";
import type { CopilotAnswer, FilterChip, Starter } from "./types";

// The small parts of an answer: the filter chips, the stats lines, the guide sections, the starter
// chips and the line a failed question leaves in the thread.

// The filter as chips. A removable chip has an x that takes just that filter off; the list is read
// again without it, with no AI call. The stage and the sort chips stay. `onRemove` is left out for a
// turn that shows no rows (its chips are only a reminder).
export function FilterChips({ chips, onRemove, busy }: { chips: FilterChip[]; onRemove?: (key: FilterChip["key"]) => void; busy: boolean }) {
  if (chips.length === 0) return null;
  return (
    <ul className="lg-askchips" aria-label="Filters" data-ask-chips>
      {chips.map((chip) => (
        <li key={chip.key} className="lg-askfilter" data-fixed={!chip.removable || !onRemove || undefined}>
          <span>{chip.label}</span>
          {chip.removable && onRemove && (
            <button type="button" className="lg-askfilter-x" aria-disabled={busy || undefined} aria-label={`Remove filter: ${chip.label}`} onClick={() => !busy && onRemove(chip.key)}>
              <CloseIcon size={12} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// The starter questions: a grid of cards (the question and a line on what it shows) in an empty
// conversation, and a compact row of chips under the question box once the thread has answers.
// Each is a fixed question in code: no AI call.
export function StarterChips({
  starters,
  onPick,
  disabled,
  compact = false,
  labelledBy,
}: {
  starters: Starter[];
  onPick: (starter: Starter) => void;
  disabled: boolean;
  compact?: boolean;
  labelledBy?: string;
}) {
  return (
    <ul className="lg-askstarters" data-compact={compact || undefined} aria-label={labelledBy ? undefined : "Questions to start with"} aria-labelledby={labelledBy}>
      {starters.map((s) => (
        <li key={s.id}>
          <button type="button" className="lg-askstarter" aria-disabled={disabled || undefined} onClick={() => !disabled && onPick(s)}>
            {compact ? (
              s.label
            ) : (
              <>
                <span className="lg-askstarter-q">{s.label}</span>
                <span className="lg-askstarter-what">{s.blurb}</span>
              </>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

// After an answer that couldn't come from the outreach log: questions that can, one press each.
export function SuggestedQuestions({ questions, onAsk, busy }: { questions: string[]; onAsk: (question: string) => void; busy: boolean }) {
  if (questions.length === 0) return null;
  return (
    <div className="lg-asksuggest">
      <p className="lg-asksuggest-lead">Questions it can answer:</p>
      <ul className="lg-askstarters" data-compact="" aria-label="Questions it can answer">
        {questions.map((q) => (
          <li key={q}>
            <button type="button" className="lg-askstarter" aria-disabled={busy || undefined} onClick={() => !busy && onAsk(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Template stats as a few sentences, or the companies at each stage, from the stats page's own numbers.
export function StatsLines({ stats }: { stats: NonNullable<CopilotAnswer["stats"]> }) {
  return (
    <div className="lg-askstats">
      <ul>
        {stats.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>
        <Link href={stats.href} className="lg-link">
          Open Stats
        </Link>
      </p>
    </div>
  );
}

// The guide sections an answer chose, word for word. The first is open, the rest are one click away.
export function GuideSections({ sections }: { sections: CopilotAnswer["guide"] }) {
  if (sections.length === 0) return null;
  return (
    <section className="lg-askguide" aria-label="From the Coppice guide">
      <h3 className="lg-tag">From the Coppice guide</h3>
      {sections.map((s, i) => (
        <Disclosure key={s.id} summary={s.title} variant="inline" defaultOpen={i === 0} className="lg-askguide-sect">
          {s.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </Disclosure>
      ))}
    </section>
  );
}

// Sixty seconds, the length of Groq's per-minute limit. The seconds are shown, not announced.
const WAIT_SECONDS = 60;

function useCountdown(active: boolean): number {
  const [left, setLeft] = useState(WAIT_SECONDS);
  useEffect(() => {
    if (!active || left <= 0) return;
    const timer = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [active, left]);
  return active ? left : 0;
}

// A question that failed, in the thread, in plain words. "Try again" when asking again can help;
// after Groq's per-minute limit it waits out the minute first, counting the seconds like Smart import.
export function FailedLine({ workspaceId, message, retryable, rateLimited, busy, onRetry }: { workspaceId: string; message: string; retryable: boolean; rateLimited: boolean; busy: boolean; onRetry: () => void }) {
  const left = useCountdown(rateLimited);
  return (
    <div className="lg-askfail">
      <AiRefusal workspaceId={workspaceId}>{message}</AiRefusal>
      {retryable && (
        <div className="lg-askfail-act">
          <button type="button" className="lg-btn lg-btn-sm" aria-disabled={busy || left > 0 || undefined} onClick={() => !busy && left <= 0 && onRetry()}>
            {left > 0 ? (
              <>
                <span aria-hidden="true">{`Try again in ${left} s`}</span>
                <span className="lg-sr">Try again in a minute</span>
              </>
            ) : (
              "Try again"
            )}
          </button>
        </div>
      )}
    </div>
  );
}
