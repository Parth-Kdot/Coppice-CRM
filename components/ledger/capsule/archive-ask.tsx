"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { askArchive } from "@/app/(app)/[workspaceId]/capsule/actions";
import { ARCHIVE_QUESTION_MAX } from "@/lib/capsule/limits";
import type { ArchiveAnswer } from "@/lib/capsule";
import { formatYmd } from "@/lib/dates";
import { AiRefusal } from "../ai-refusal";
import { AiWait, type WaitStep } from "../ai-wait";
import { DemoAiNote } from "../demo-note";
import { useRun } from "./use-run";

// Ask the Archive: a question box over what past boards wrote down. Retrieval is by code, one model
// call reads the best matching notes, and code checks every sentence against them. The answer opens
// with one direct sentence (code's own from the records when it has one, else the first checked
// sentence), then the rest as a list, each with its source under it: the quote when the sentence
// doesn't already say it word for word, the kind of note, the date and a link to the company.
// Nothing is stored. Enter asks; Shift+Enter starts a new line. "No match" and "unclear" are plain lines.

// One model with 45 seconds (ARCHIVE_ASK in lib/ai/client.ts).
const WAIT: readonly WaitStep[] = [
  { from: 0, say: "Reading the best matching notes. This usually takes a few seconds." },
  { from: 12, say: "Still reading. The AI is slow right now, and Coppice gives up at 45 seconds." },
];

export function ArchiveAsk({ workspaceId, perDay }: { workspaceId: string; perDay: number }) {
  const id = useId();
  const { run, stop, pending, error } = useRun<ArchiveAnswer>(askArchive);
  const [answer, setAnswer] = useState<{ question: string; data: ArchiveAnswer } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");

  const submit = async () => {
    const question = text.trim();
    if (question.length < 3 || pending) return;
    setAnswer(null);
    const result = await run({ workspaceId, question });
    if (result?.ok) setAnswer({ question, data: result.data });
  };

  return (
    <div className="lg-cap-ask" data-tour="capsule-ask">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="lg-label" htmlFor={`${id}-q`}>
          Ask what past boards wrote
        </label>
        <textarea
          id={`${id}-q`}
          ref={field}
          className="lg-textarea lg-cap-q"
          rows={2}
          maxLength={ARCHIVE_QUESTION_MAX}
          value={text}
          placeholder="For example: when do companies answer about the career fair?"
          aria-describedby={`${id}-hint`}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <div className="lg-cap-askrow">
          <button type="submit" className="lg-btn" disabled={pending || text.trim().length < 3}>
            {pending ? "Looking..." : "Ask"}
          </button>
          <p id={`${id}-hint`} className="lg-hint">
            Answers come only from your companies&apos; notes, with the quote that backs each one. Each person can ask up to {perDay} questions a day.
          </p>
        </div>
      </form>
      <div className="lg-cap-answer-slot">{pending && <AiWait steps={WAIT} onStop={stop} />}</div>
      {error && <AiRefusal workspaceId={workspaceId}>{error}</AiRefusal>}
      {answer && <DemoAiNote />}
      {answer && <Answer workspaceId={workspaceId} question={answer.question} data={answer.data} />}
    </div>
  );
}

type Sentence = Extract<ArchiveAnswer, { status: "answered" }>["sentences"][number];
type Note = Extract<ArchiveAnswer, { status: "answered" }>["footnotes"][number];

const squash = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

// Where one sentence came from, as a quiet line under it.
function Sources({ workspaceId, sentence, notes }: { workspaceId: string; sentence: Sentence; notes: Map<number, Note> }) {
  const cited = sentence.footnotes.flatMap((n) => notes.get(n) ?? []);
  if (cited.length === 0) return null;
  return (
    <p className="lg-cap-source">
      {cited.map((f, i) => (
        <span key={f.n}>
          {i > 0 && "; "}
          {f.quote && !squash(sentence.text).includes(squash(f.quote)) && (
            <>
              <q className="lg-quote">{f.quote}</q>{" "}
            </>
          )}
          {f.kind === "company" ? "Company notes" : "Outreach note"}, {formatYmd(f.date, { month: "short", day: "numeric", year: "numeric" })},{" "}
          <Link className="lg-link" href={`/${workspaceId}/companies/${f.companyId}`}>
            {f.companyName}
          </Link>
        </span>
      ))}
    </p>
  );
}

function Answer({ workspaceId, question, data }: { workspaceId: string; question: string; data: ArchiveAnswer }) {
  if (data.status === "none") {
    return (
      <div className="lg-cap-answer" data-status="none">
        <p className="lg-cap-answerq">{question}</p>
        <p>{data.message}</p>
      </div>
    );
  }
  const notes = new Map(data.footnotes.map((f) => [f.n, f]));
  // Code's own direct answer leads when there is one; otherwise the first checked sentence does.
  const first = data.lead ? null : (data.sentences[0] ?? null);
  const rest = data.lead ? data.sentences : data.sentences.slice(1);
  return (
    <div className="lg-cap-answer" data-status="answered">
      <p className="lg-cap-answerq">{question}</p>
      <p className="lg-cap-lead">{data.lead ?? first?.text}</p>
      {first && <Sources workspaceId={workspaceId} sentence={first} notes={notes} />}
      {rest.length > 0 && (
        <ul className="lg-cap-sentences" aria-label="What the notes say">
          {rest.map((s, i) => (
            <li key={i}>
              <p className="lg-cap-sentence">{s.text}</p>
              <Sources workspaceId={workspaceId} sentence={s} notes={notes} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
