"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ErrorLine } from "@/components/ledger/shared";
import { useLazyDisclosure } from "@/components/ledger/lazy-disclosure";
import { useConfirm, useNotify } from "@/components/ledger/providers";
import { focusSoon, type FocusTarget } from "@/components/ledger/focus";
import { Tick } from "@/components/ledger/marks";
import { completeStamp, removeAway } from "@/components/ledger/motion-kit";
import type { ActionResult } from "@/lib/validation";
import "@/components/ledger/forms.css";

// Runs a server action from a form with one submit button. A refusal is written under the form,
// where the person is looking; a success is written as a margin note.
//
// Optional extras (all off by default, so a form without them behaves as it always has):
//   focusAfter       a selector, or a function returning an element, focused once the action
//                    succeeds and the new render is in place (focusSoon), so focus never falls to
//                    <body> when the form itself disappears.
//   submitAriaLabel  the button's accessible name when its text alone is ambiguous ("Remove Priya").
//   quietError       do not write a refusal under the form, for a form whose caller already shows it
//                    (the previous versions list writes it as a margin note).
//   refreshOnError   router.refresh() after a refusal, for stale-state refusals ("already held").
//   submitClassName  extra classes on the submit button, after the lg-btn ones.
//   submitDataTour   data-tour on the submit button, for the onboarding tour.
//   savedNote        write the success message beside the button (a settings Save) instead of as a
//                    margin note, with a tick, stamped by the motion kit when it lands; it clears
//                    as soon as the form is edited again.
//   successUndo      offered as "Undo" in the success note, for a change that is easy to take
//                    back (releasing your own claim), so it needs no "are you sure?" first.
//   closeOnSuccess   the form sits in a disclosure (Add a template, Edit): on success that closes,
//                    and focus goes to its summary, so the next one starts from a fresh form.
//   onLost           a refusal nobody can read under the form, because the same answer took the form
//                    off the page (the claim is someone else's now, the person is no longer an
//                    owner). By default it is written as a margin note.
//   errorFields      which box a server refusal is about, by words in the refusal: { body:
//                    ["placeholder"] } writes "...placeholder..." under the box named "body".
//   leaveRow         the form removes the list row it sits in (Disconnect, Cancel an invitation):
//                    on success that <li> slides away and its space closes (the motion kit's
//                    removeAway) before the server's fresh list is drawn, and focus moves to the
//                    next row's button (else the one before, else focusAfter).
//
// ActionFormPending / useActionFormPending(): children read whether the action is in flight, so a
// keyboard shortcut (log-form's Ctrl+Enter) can refuse to requestSubmit() while it is.

// How soon after a refusal the form has to leave the page for the refusal to count as lost with it.
const LOST_WITHIN_MS = 1500;

const ActionFormPending = createContext<boolean>(false);
export function useActionFormPending(): boolean {
  return useContext(ActionFormPending);
}

type Props = {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  submitLabel: string;
  successMessage?: string;
  // Asks "are you sure?" first, in the page's own dialog; for removing someone or leaving.
  confirmMessage?: string;
  // The confirm's yes button is red: for removing, archiving, disconnecting.
  danger?: boolean;
  // The main button of its page: a moss fill.
  primary?: boolean;
  // A smaller button, for rows of controls inside a list.
  small?: boolean;
  // Layout of the form's row; the default wraps the button and any message under the fields.
  className?: string;
  // Runs after the action succeeds, for clearing state React's own form reset doesn't reach. If it
  // returns a promise (a row leaving with the motion kit's removeAway), the server's fresh render
  // waits for it, so the row isn't pulled out from under its own exit.
  onSuccess?: () => void | Promise<void>;
  focusAfter?: string | (() => HTMLElement | null);
  submitAriaLabel?: string;
  refreshOnError?: boolean;
  quietError?: boolean;
  submitClassName?: string;
  submitDataTour?: string;
  savedNote?: boolean;
  leaveRow?: boolean;
  closeOnSuccess?: boolean;
  errorFields?: Record<string, string[]>;
  successUndo?: () => void;
  onLost?: (error: string) => void;
  children?: ReactNode;
};

// Every box the browser would refuse (empty but required, not an email, too long), with the reason in
// the app's own words. The form sets noValidate, so the browser's bubble never shows and this is said
// under each box instead, all at once, with the first one focused. A box can bring its own words for
// being empty (data-empty).
type BadBox = { el: HTMLElement; message: string };
function invalidBoxes(form: HTMLFormElement): BadBox[] {
  const bad: BadBox[] = [];
  for (const el of form.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >("input, textarea, select")) {
    if (el.type === "hidden" || el.disabled || el.checkValidity()) continue;
    // Its label: one pointing at it (for=), else the one wrapped around it (its .lg-label words).
    const wrapping = el.closest("label");
    const label =
      (el.id
        ? form.querySelector(`label[for="${CSS.escape(el.id)}"]`)
        : null) ??
      wrapping?.querySelector(".lg-label") ??
      null;
    const name = (label?.textContent ?? el.getAttribute("aria-label") ?? "")
      .replace(/\(required\)/i, "")
      .trim();
    const what = name
      ? name.charAt(0).toLowerCase() + name.slice(1)
      : "this box";
    const Named = name
      ? name.charAt(0).toUpperCase() + name.slice(1)
      : "This box";
    const v = el.validity;
    const message = v.valueMissing
      ? (el.dataset.empty ?? `${Named} can't be empty.`)
      : v.typeMismatch && el.type === "email"
        ? "That doesn't look like an email address. Check for a typo."
        : v.typeMismatch && el.type === "url"
          ? "Enter a web address like acme.com."
          : v.tooShort
            ? `${Named} needs at least ${(el as HTMLInputElement).minLength} characters.`
            : v.tooLong
              ? `That's longer than ${what} allows.`
              : el.validationMessage;
    bad.push({ el, message });
  }
  return bad;
}

// The row after (else before) `li`, its first button: where focus goes when `li` leaves.
function nextRowControl(li: Element | null | undefined): HTMLElement | null {
  const sibling = li?.nextElementSibling ?? li?.previousElementSibling;
  return (
    sibling?.querySelector<HTMLElement>("button:not([disabled]), a[href]") ??
    null
  );
}

export function ActionForm({
  action,
  submitLabel,
  successMessage,
  confirmMessage,
  danger = false,
  primary = false,
  small = false,
  className = "flex flex-wrap items-center gap-2",
  onSuccess,
  focusAfter,
  submitAriaLabel,
  refreshOnError = false,
  quietError = false,
  submitClassName,
  submitDataTour,
  savedNote = false,
  leaveRow = false,
  closeOnSuccess = false,
  errorFields,
  successUndo,
  onLost,
  children,
}: Props) {
  const notify = useNotify();
  const router = useRouter();
  // Read when the action returns, so the latest props are used even if the form re-rendered meanwhile.
  const lazy = useLazyDisclosure();
  const latest = useRef({ focusAfter, refreshOnError, successUndo, onLost });
  useEffect(() => {
    latest.current = { focusAfter, refreshOnError, successUndo, onLost };
  });
  // The last refusal and when it came, for the render that removes this form right after it (onLost).
  const refused = useRef<{ error: string; at: number } | null>(null);
  const gone = useRef(false);
  const lost = useCallback((error: string) => (latest.current.onLost ? latest.current.onLost(error) : notify(error, "error")), [notify]);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (refused.current && performance.now() - refused.current.at < LOST_WITHIN_MS) lost(refused.current.error);
    };
  }, [lost]);
  // focusAfter waits for the render that carries the result (and the server's fresh page), or for
  // this form's unmount when that render removes it.
  const focusNext = useRef<FocusTarget>(null);
  // The inline "Saved" note belongs to this success: shown until the form is edited or sent again.
  const [savedFor, setSavedFor] = useState<ActionResult | null>(null);
  // The margin note is written when the action returns, not from an effect, so it still appears
  // when the form that sent it is gone by then (a fact that moved to the other list, a deleted row).
  const [state, formAction, pending] = useActionState(
    async (prev: ActionResult | null, data: FormData) => {
      // Sent again: the earlier refusal is answered, so it is never "lost" when this one leaves the page.
      refused.current = null;
      const result = await action(prev, data);
      refused.current = result.ok || quietError ? null : { error: result.error, at: performance.now() };
      if (refused.current && gone.current) lost(refused.current.error);
      const undo = latest.current.successUndo;
      if (result.ok && successMessage && !savedNote)
        notify(
          successMessage,
          "ok",
          undo ? { action: { label: "Undo", onSelect: undo } } : undefined,
        );
      if (savedNote) setSavedFor(result.ok ? result : null);
      // The form is sent from onSubmit (not as the form's action), so React doesn't clear it on its
      // own: a refused form keeps what was typed, and only a success empties it, as before.
      if (result.ok) form.current?.reset();
      if (result.ok) await onSuccess?.();
      if (result.ok && closeOnSuccess && lazy) lazy.close();
      else if (result.ok && closeOnSuccess) {
        const details = form.current?.closest("details");
        const summary =
          details?.querySelector<HTMLElement>(":scope > summary") ?? null;
        if (details) details.open = false;
        if (summary) focusNext.current = summary;
      }
      let rowNext: HTMLElement | null = null;
      if (result.ok && leaveRow) {
        const li = form.current?.closest("li");
        rowNext = nextRowControl(li);
        await removeAway(li, { focus: rowNext });
      }
      if (result.ok && (rowNext || latest.current.focusAfter))
        focusNext.current = rowNext ?? latest.current.focusAfter ?? null;
      if (!result.ok && latest.current.refreshOnError) router.refresh();
      return result;
    },
    null,
  );
  useEffect(() => {
    if (!focusNext.current) return;
    focusSoon(focusNext.current);
    focusNext.current = null;
  }, [state]);
  useEffect(
    () => () => {
      if (focusNext.current) focusSoon(focusNext.current);
    },
    [],
  );
  const savedRef = useRef<HTMLSpanElement>(null);
  const showSaved =
    savedNote && !!successMessage && savedFor !== null && savedFor === state;
  useEffect(() => {
    if (!showSaved) return;
    void completeStamp(savedRef.current, {
      mark: savedRef.current?.querySelector("svg"),
    });
  }, [showSaved, state]);
  const confirm = useConfirm();
  const form = useRef<HTMLFormElement>(null);
  // Set once the person has said yes, so the submit that follows goes straight through.
  const confirmed = useRef(false);
  // The boxes the browser would refuse, said in the app's words (invalidBoxes), each until it is edited.
  const [invalid, setInvalid] = useState<BadBox[]>([]);
  useEffect(() => {
    for (const { el } of invalid) el.setAttribute("aria-invalid", "true");
    return () => invalid.forEach(({ el }) => el.removeAttribute("aria-invalid"));
  }, [invalid]);

  // A refusal from the server about a form with one box to type in is about that box: it is written
  // under the box and the box is marked, like the browser's own refusals above. Cleared on edit.
  const [serverField, setServerField] = useState<HTMLElement | null>(null);
  // The refusal the person has since typed over: no longer shown anywhere.
  const [editedAfter, setEditedAfter] = useState<ActionResult | null>(null);
  useLayoutEffect(() => {
    if (!state || state.ok || !form.current) {
      setServerField(null);
      return;
    }
    const named = Object.entries(errorFields ?? {}).find(([, words]) =>
      words.some((w) => state.error.toLowerCase().includes(w.toLowerCase())),
    )?.[0];
    const byName = named
      ? form.current.querySelector<HTMLElement>(`[name="${CSS.escape(named)}"]`)
      : null;
    if (byName) {
      setServerField(byName);
      return;
    }
    const boxes = [
      ...form.current.querySelectorAll<HTMLElement>(
        "input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea",
      ),
    ].filter((el) => !(el as HTMLInputElement).disabled);
    setServerField(boxes.length === 1 ? boxes[0] : null);
  }, [state, errorFields]);
  useEffect(() => {
    if (!serverField) return;
    serverField.setAttribute("aria-invalid", "true");
    return () => serverField.removeAttribute("aria-invalid");
  }, [serverField]);

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e) => {
        const bad = invalidBoxes(e.currentTarget);
        setInvalid(bad);
        if (bad.length > 0) {
          e.preventDefault();
          focusSoon(bad[0].el);
          return;
        }
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent)
          .submitter as HTMLElement | null;
        const send = () => {
          if (!form.current) return;
          const data = new FormData(
            form.current,
            submitter && form.current.contains(submitter)
              ? submitter
              : undefined,
          );
          startTransition(() => formAction(data));
        };
        if (!confirmMessage || confirmed.current) {
          confirmed.current = false;
          send();
          return;
        }
        void confirm({
          message: confirmMessage,
          confirmLabel: submitLabel,
          danger,
        }).then((ok) => {
          if (!ok) return;
          confirmed.current = true;
          form.current?.requestSubmit(submitter);
        });
      }}
      onInput={
        showSaved || invalid.length > 0 || serverField
          ? (e) => {
              if (showSaved) setSavedFor(null);
              if (invalid.some(({ el }) => el === e.target)) setInvalid(invalid.filter(({ el }) => el !== e.target));
              if (serverField && serverField === e.target) {
                setServerField(null);
                setEditedAfter(state);
              }
            }
          : undefined
      }
      className={className}
    >
      <ActionFormPending value={pending}>{children}</ActionFormPending>
      <button
        type="submit"
        disabled={pending}
        aria-label={submitAriaLabel}
        data-tour={submitDataTour}
        className={`lg-btn ${small ? "lg-btn-sm" : ""} ${primary ? "lg-btn-primary" : ""}${submitClassName ? ` ${submitClassName}` : ""}`}
      >
        {pending ? "Working..." : submitLabel}
      </button>
      {savedNote && (
        // Always in the page, so the note is announced when it is written into it.
        <span className="lg-saved-slot" role="status">
          {showSaved && !pending && (
            <span className="lg-saved" ref={savedRef}>
              <Tick size={16} auto={false} className="lg-tick-draw" />
              {successMessage}
            </span>
          )}
        </span>
      )}
      {invalid.map(({ el, message }) => (
        <FieldError key={message} field={el} message={message} />
      ))}
      {invalid.length === 0 && state && !state.ok && !quietError && serverField && (
        <FieldError field={serverField} message={state.error} />
      )}
      {invalid.length === 0 &&
        state &&
        !state.ok &&
        !quietError &&
        !serverField &&
        editedAfter !== state && (
          <div className="w-full">
            <ErrorLine>{state.error}</ErrorLine>
          </div>
        )}
    </form>
  );
}

// A box's own error, written right under that box (not under the form's button), and tied to it
// with aria-describedby. The slot is a node of its own placed after the box's wrapper, removed with
// the message.
function FieldError({
  field,
  message,
}: {
  field: HTMLElement;
  message: string;
}) {
  // Made once, on the client (a FieldError only ever appears after a press), then placed by the effect.
  const [slot] = useState(() => {
    const node = document.createElement("div");
    node.className = "lg-fielderror";
    node.id = `${field.id || "field"}-err-${Math.random().toString(36).slice(2, 8)}`;
    return node;
  });
  useLayoutEffect(() => {
    const anchor = field.closest(".lg-field, label, .lg-fieldrow, .lg-stepper") ?? field;
    const owner = field.closest("form");
    // A box sitting in the form's own row beside the button (Add fact, Create workspace): under the
    // whole row, so the box keeps its width. A box in a wrapper of its own: right under that wrapper.
    if (owner && anchor.parentElement === owner) owner.append(slot);
    else anchor.insertAdjacentElement("afterend", slot);
    const before = field.getAttribute("aria-describedby");
    field.setAttribute(
      "aria-describedby",
      before ? `${before} ${slot.id}` : slot.id,
    );
    return () => {
      slot.remove();
      if (before) field.setAttribute("aria-describedby", before);
      else field.removeAttribute("aria-describedby");
    };
  }, [field, slot]);
  return createPortal(<ErrorLine>{message}</ErrorLine>, slot);
}
