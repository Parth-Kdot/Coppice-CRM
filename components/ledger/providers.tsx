"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { CheckIcon, WarningIcon } from "./icons";
import "./ledger.css";

// Two small services every Ledger screen shares: margin notes (the one place feedback is written)
// and a confirmation dialog.

// ----- Margin notes -----

// A note may carry one follow-up (e.g. "See it" after a slip moved off screen); it then holds longer.
// `avoid` names what the note must not cover (the heading a fact just landed on, the slip that just
// moved): the lane steps aside while it would (placeLane).
type NoteOptions = { action?: { label: string; onSelect: () => void }; avoid?: Element | null };
type Note = { id: number; text: string; tone: "ok" | "error"; action?: NoteOptions["action"]; at: number };
type Notify = (text: string, tone?: "ok" | "error", options?: NoteOptions) => void;

// At most two notes at once, each held briefly (the CSS fade-out starts just before the timer).
const MAX_NOTES = 2;
const HOLD_MS = 2700;
const HOLD_ACTION_MS = 6000;
// A note belongs to the page it was written on: going to another page clears it, so it never lies
// over the next page's controls (a "Claimed" note over the company page's follow-up chips). A note
// written just before the move (an action that saves, then opens the next page) is kept.
const KEEP_ACROSS_MS = 800;

function overlaps(a: DOMRect, b: DOMRect): boolean {
  return a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// The page's top controls a lifted note must stay under: the header, and the board's toolbar and
// phone stage strip (Add a company, ⋯, the stage buttons).
const TOP_CONTROLS = ".lg-head, .lg-btop, .lg-bstrip";

// Where the lane sits: one anchor, at the foot of the page (bottom left of the page column, clear of
// the action column at the right; on a phone centred just above the tab bar), so a note turns up in
// the same place on every page and never covers the header, the headings or a page's toolbar. It
// never jumps to another corner. Only when a note there would lie over what the person is working
// on (the focused control, or what the caller asked to keep clear, like the slip that just moved),
// it rises in the same column to sit just above that control, as long as it stays below the page's
// top controls; otherwise it stays at the foot. Measured, so it holds on any page.
function placeLane(lane: HTMLElement, avoid: (Element | null | undefined)[]) {
  // The focused control with the small form around it (an open editor's Save sits beside its field).
  const active = document.activeElement;
  const form = active?.closest("form");
  const focused = form && form.getBoundingClientRect().height < window.innerHeight / 2 ? form : active;
  const keep = [focused, ...avoid].filter(
    (el): el is Element => el instanceof Element && el !== document.body && el !== document.documentElement && !lane.contains(el),
  );
  lane.removeAttribute("data-at");
  lane.style.removeProperty("bottom");
  if (keep.length === 0 || lane.childElementCount === 0) return;
  const hits = () => {
    const r = lane.getBoundingClientRect();
    return keep.map((el) => el.getBoundingClientRect()).filter((b) => overlaps(r, b));
  };
  const inTheWay = hits();
  if (inTheWay.length === 0) return;
  const lane0 = lane.getBoundingClientRect();
  // Lifted above the whole card the control sits in, heading included: above the form alone, the
  // note landed on the card's heading (the "Claimed" note over "Log outreach" on a phone).
  const cardTops = keep.flatMap((el) => {
    const heading = el.closest("section")?.querySelector(":scope > h2, :scope > h3");
    const box = heading?.getBoundingClientRect();
    return box && box.height > 0 && box.top > 0 ? [box.top] : [];
  });
  const top = Math.min(...inTheWay.map((b) => b.top), ...cardTops);
  const ceiling = Math.max(
    0,
    ...[...document.querySelectorAll(TOP_CONTROLS)].map((el) => el.getBoundingClientRect()).filter((b) => b.height > 0 && b.bottom < window.innerHeight / 2).map((b) => b.bottom),
  );
  if (top - 8 - lane0.height >= ceiling + 8) {
    lane.setAttribute("data-at", "lifted");
    lane.style.setProperty("bottom", `${Math.round(window.innerHeight - top + 8)}px`);
  }
}

const NoteContext = createContext<Notify>(() => undefined);
export const useNotify = (): Notify => useContext(NoteContext);

// The workspace shell has its own lane for notes, fixed at the foot of the page column and empty
// when idle (above the tab bar on a phone). Screens without the shell (the workspace list) get a
// fixed lane at the bottom left instead.
const NoteLaneContext = createContext<(el: HTMLElement | null) => void>(() => undefined);
export const useNoteLane = () => useContext(NoteLaneContext);
// A modal sheet (the board's look-alikes) makes the rest of the page inert, so while one is
// open it offers a lane of its own and notes are written there instead, where they can be seen and
// are read aloud.
const SheetNoteLaneContext = createContext<(el: HTMLElement | null) => void>(() => undefined);
export const useSheetNoteLane = () => useContext(SheetNoteLaneContext);

// ----- Confirm -----

// danger: the yes button takes the red danger style, for removing, archiving and deleting.
type ConfirmOptions = { message: string; confirmLabel?: string; cancelLabel?: string; title?: string; danger?: boolean };
type Confirm = (options: ConfirmOptions) => Promise<boolean>;

// "Archive Acme? It leaves the board and queue." is a question and what follows from it: the question
// is the heading, the rest reads as body text under it.
function splitQuestion(message: string): [string, string | null] {
  const at = message.lastIndexOf("? ");
  return at < 0 ? [message, null] : [message.slice(0, at + 1), message.slice(at + 2)];
}

const ConfirmContext = createContext<Confirm>(() => Promise.resolve(false));
export const useConfirm = (): Confirm => useContext(ConfirmContext);

export function LedgerProviders({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [lane, setLane] = useState<HTMLElement | null>(null);
  const [sheetLane, setSheetLane] = useState<HTMLElement | null>(null);
  const nextId = useRef(1);
  const timers = useRef<Set<number>>(new Set());
  const fallbackLane = useRef<HTMLDivElement>(null);
  // What the newest note must not cover, read when the lane is placed.
  const avoid = useRef<Element | null>(null);

  const notify = useCallback<Notify>((text, tone = "ok", options) => {
    const id = nextId.current++;
    avoid.current = options?.avoid ?? null;
    setNotes((current) => [...current.slice(-(MAX_NOTES - 1)), { id, text, tone, action: options?.action, at: Date.now() }]);
    const timer = window.setTimeout(
      () => {
        timers.current.delete(timer);
        setNotes((current) => current.filter((n) => n.id !== id));
      },
      options?.action ? HOLD_ACTION_MS : HOLD_MS,
    );
    timers.current.add(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);

  const pathname = usePathname();
  const seenPath = useRef(pathname);
  useEffect(() => {
    if (seenPath.current === pathname) return;
    seenPath.current = pathname;
    const now = Date.now();
    setNotes((current) => (current.some((n) => now - n.at > KEEP_ACROSS_MS) ? current.filter((n) => now - n.at <= KEEP_ACROSS_MS) : current));
  }, [pathname]);

  const [pending, setPending] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        setPending({ options, resolve });
      }),
    [],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (pending && dialog && !dialog.open) dialog.showModal();
  }, [pending]);

  const finish = (ok: boolean) => {
    const current = pending;
    setPending(null);
    dialogRef.current?.close();
    current?.resolve(ok);
  };

  const [question, detail] = pending?.options.title ? [pending.options.title, pending.options.message] : splitQuestion(pending?.options.message ?? "");
  const noteTarget = sheetLane ?? lane;
  const dismiss = (id: number) => setNotes((current) => current.filter((n) => n.id !== id));
  const noteList = notes.map((note) => (
    <p key={note.id} className={`lg-note ${note.tone === "error" ? "lg-note-error" : "lg-note-ok"}${note.action ? " lg-note-long" : ""}`}>
      {note.tone === "error" ? <WarningIcon size={16} /> : <CheckIcon size={16} />}
      <span>{note.text}</span>
      {note.action && (
        <button
          type="button"
          className="lg-linkbtn lg-note-act"
          onClick={() => {
            dismiss(note.id);
            note.action?.onSelect();
            // The note (and this button) goes: unless the action moved focus somewhere, it lands on
            // the page itself rather than falling to <body>.
            requestAnimationFrame(() => {
              const active = document.activeElement;
              if (!active || active === document.body) document.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
            });
          }}
        >
          {note.action.label}
        </button>
      )}
    </p>
  ));

  // Place the page's lane each time a note is written, and again if focus moves (or is scrolled)
  // under it while notes are showing. A sheet's own lane stays where the sheet puts it.
  const newest = notes.at(-1)?.id;
  useLayoutEffect(() => {
    const pageLane = sheetLane ? null : (lane ?? fallbackLane.current);
    if (!pageLane) return;
    if (newest === undefined) {
      pageLane.removeAttribute("data-at");
      pageLane.style.removeProperty("bottom");
      return;
    }
    placeLane(pageLane, [avoid.current]);
    // Again when focus moves, or the page (or a board column) scrolls what has focus under the
    // lane (once per frame).
    let frame = 0;
    const again = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        placeLane(pageLane, [avoid.current]);
      });
    };
    document.addEventListener("focusin", again);
    document.addEventListener("scroll", again, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", again);
      document.removeEventListener("scroll", again, { capture: true });
    };
  }, [sheetLane, lane, newest]);

  return (
    <NoteContext.Provider value={notify}>
      <NoteLaneContext.Provider value={setLane}>
        <SheetNoteLaneContext.Provider value={setSheetLane}>
          <ConfirmContext.Provider value={confirm}>
            {children}
            {noteTarget ? (
              createPortal(noteList, noteTarget)
            ) : (
              <div ref={fallbackLane} className="lg-notes" aria-live="polite" aria-atomic="false">
                {noteList}
              </div>
            )}
            <dialog
              ref={dialogRef}
              className="lg-dialog"
              aria-labelledby="lg-confirm-message"
              aria-describedby={detail ? "lg-confirm-detail" : undefined}
              onCancel={(event) => {
                event.preventDefault();
                finish(false);
              }}
              onClick={(event) => {
                if (event.target === dialogRef.current) finish(false);
              }}
            >
              {pending && (
                <div className="p-5">
                  <div className="flex items-start gap-3">
                    <WarningIcon className="mt-0.5 flex-none text-ink-2" />
                    <div className="lg-wrap-any">
                      <p id="lg-confirm-message" className="font-display text-[length:var(--fs-4)] font-normal leading-snug">
                        {question}
                      </p>
                      {detail && (
                        <p id="lg-confirm-detail" className="mt-1.5 text-ink-2">
                          {detail}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <button type="button" className="lg-btn whitespace-normal" onClick={() => finish(false)} autoFocus>
                      {pending.options.cancelLabel ?? "Cancel"}
                    </button>
                    <button
                      type="button"
                      className={`lg-btn ${pending.options.danger ? "lg-btn-danger" : "lg-btn-primary"} whitespace-normal text-left`}
                      onClick={() => finish(true)}
                    >
                      {pending.options.confirmLabel ?? "Yes, continue"}
                    </button>
                  </div>
                </div>
              )}
            </dialog>
          </ConfirmContext.Provider>
        </SheetNoteLaneContext.Provider>
      </NoteLaneContext.Provider>
    </NoteContext.Provider>
  );
}
