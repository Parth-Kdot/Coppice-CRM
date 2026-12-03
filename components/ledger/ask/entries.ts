import type { CopilotAnswer, Entry, TurnView } from "./types";

// The thread as the screen keeps it, and the small moves between its states. Pure, so they are
// tested directly (tests/ask-entries.test.ts). At most two answered turns carry their rows: the
// newest, and while a new question is on its way or just answered, the one before it, so what the
// person just read stays on screen. Every older turn is a question, a sentence and chips, which is
// exactly what a reloaded thread has.

const blank = (): Omit<Entry, "key" | "question" | "status"> => ({
  turnId: null,
  reply: "",
  view: "none",
  chips: [],
  answer: null,
  error: null,
  retryable: false,
  rateLimited: false,
  problem: null,
  doneCards: [],
});

export const pendingEntry = (key: string, question: string): Entry => ({ ...blank(), key, question, status: "pending" });

export function fromAnswer(key: string, answer: CopilotAnswer, doneCards: string[] = []): Entry {
  return { ...blank(), key, turnId: answer.turnId, question: answer.question, status: "answered", reply: answer.reply, view: answer.view, chips: answer.chips, answer, doneCards };
}

export function fromTurn(turn: TurnView): Entry {
  const failed = turn.status === "FAILED";
  return {
    ...blank(),
    key: turn.turnId,
    turnId: turn.turnId,
    question: turn.question,
    status: failed ? "failed" : "answered",
    reply: turn.reply,
    view: turn.view,
    chips: turn.chips,
    error: turn.error,
    retryable: turn.retryable,
    doneCards: [],
  };
}

// A question that got no answer. `retryable` and `rateLimited` come from the server's failure.
export function failedEntry(entry: Entry, failure: { error: string; turnId: string | null; retryable: boolean; rateLimited: boolean }): Entry {
  return { ...entry, status: "failed", turnId: failure.turnId, error: failure.error, retryable: failure.retryable, rateLimited: failure.rateLimited };
}

// Before a new question: every entry gives up its rows except the newest one that has them, so the
// answer the person just read stays open above the new one and only older ones fold.
export function collapse(entries: Entry[]): Entry[] {
  let keep: string | null = null;
  for (const e of entries) if (e.answer) keep = e.key;
  return entries.map((e) => (e.answer && e.key !== keep ? { ...e, answer: null } : e));
}

// The thread a reloaded page starts from: every answered turn, and the newest answered turn's rows.
// A question that failed before the reload is left out: its error is stale by now, and a red line
// at the top of a fresh page reads as if something just went wrong. Asking it again is one line.
export function initialEntries(turns: TurnView[], latest: CopilotAnswer | null): Entry[] {
  return turns.filter((turn) => turn.status !== "FAILED").map((turn) => {
    const entry = fromTurn(turn);
    return latest && latest.turnId === turn.turnId ? fromAnswer(entry.key, latest) : entry;
  });
}

// An answer read again for an entry already in the thread (Show again, a chip taken off, a refresh
// after a change): it takes the rows, and every other entry gives its rows up.
export function withAnswer(entries: Entry[], key: string, answer: CopilotAnswer): Entry[] {
  return entries.map((e) => (e.key === key ? fromAnswer(e.key, answer, e.doneCards) : e.answer ? { ...e, answer: null } : e));
}

// What a screen reader hears when an answer arrives: the sentence, then the code-built summary.
export const announcement = (answer: CopilotAnswer): string => [answer.reply, answer.summary].filter(Boolean).join(" ");
