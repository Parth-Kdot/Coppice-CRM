"use client";

import { useSyncExternalStore } from "react";
import { CopyLinkIcon } from "./icons";
import { useNotify } from "./providers";

// A note typed into a log form and not logged yet, kept for this browser tab (sessionStorage, one per
// company). A claim can run out or go to someone else while the note is being typed; the page then
// redraws without the form, and the note must not go with it. The form writes each change here and
// reads it back when it is drawn again; while there is no form, KeptNote shows the note with a way to
// copy it. Logging the entry or pressing Discard clears it, and signing out clears them all.

const keyFor = (companyId: string) => `lg-note:${companyId}`;
const CHANGED = "lg-note";

export function keepNote(companyId: string, note: string): void {
  try {
    if (note.trim()) window.sessionStorage.setItem(keyFor(companyId), note);
    else window.sessionStorage.removeItem(keyFor(companyId));
  } catch {
    // Storage blocked: the note lives in the form alone.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function readKeptNote(companyId: string): string {
  try {
    return window.sessionStorage.getItem(keyFor(companyId)) ?? "";
  } catch {
    return "";
  }
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
};

export function useKeptNote(companyId: string): string {
  return useSyncExternalStore(
    subscribe,
    () => readKeptNote(companyId),
    () => "",
  );
}

export function KeptNote({ companyId }: { companyId: string }) {
  const note = useKeptNote(companyId);
  const notify = useNotify();
  if (!note) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(note);
      notify("Copied your note.");
    } catch {
      notify("Could not copy. Select the note and copy it yourself.", "error");
    }
  };
  return (
    <section className="lg-keptnote" aria-labelledby="kept-note-h">
      <h2 id="kept-note-h" className="lg-h3">
        Your note isn&apos;t logged
      </h2>
      <p className="lg-hint">You typed this here while you could still log outreach. It is kept in this browser tab only.</p>
      <p className="lg-keptnote-text">{note}</p>
      <div className="lg-keptnote-acts">
        <button type="button" className="lg-btn lg-btn-sm" onClick={copy}>
          <CopyLinkIcon size={16} />
          Copy note
        </button>
        <button type="button" className="lg-btn lg-btn-sm lg-btn-quiet" onClick={() => keepNote(companyId, "")}>
          Discard
        </button>
      </div>
    </section>
  );
}
