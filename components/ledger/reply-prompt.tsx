"use client";

import { useActionState, useCallback, useId, useRef, useState } from "react";
import { markReply, unmarkReply } from "@/app/(app)/[workspaceId]/companies/actions";
import { CHANNEL_LABELS } from "@/lib/channels";
import type { ReplyChoice } from "@/lib/companies";
import { useDates } from "@/components/ledger/time-zone";
import type { ActionResult } from "@/lib/validation";
import { CheckIcon } from "./icons";
import { useNotify } from "./providers";
import { ErrorLine } from "./shared";
import { ShowMore } from "./show-more";
import { focusSoon } from "./focus";
import { completeStamp } from "./motion-kit";
import "./templates.css";

// "Which outreach got the reply?": asked once a company moves into Replied, In conversation or
// Committed from an earlier stage, or into Declined from Not contacted or Contacted (lib/stages.ts
// opensReply). The person picks the entry that got the answer and template stats count it, or skips.
// A plain dialog over the page: Escape or Skip closes it and nothing is saved. The newest 5 entries
// show (older ones one click away), each with one line of its note (the whole note once picked). With
// a single entry it is picked already and the button says so. Once marked, the picked entry is
// stamped (a press, a moss ring, the check settling onto it) and the dialog closes.
// `declined` switches to the Declined wording ("Did they answer?"). It never pre-picks a lone
// entry, since many declines are the club giving up and one click shouldn't turn that into a reply.

const NEWEST = 5;

// After a move that opens a reply, a company with exactly one outreach entry needs no question: that
// entry got the reply. The mover marks it straight away (useQuickReply) and says so in one note with
// "Not the reply" to take it back. Not for Declined (many declines are the club giving up), and an
// entry already marked needs nothing at all. Returns the entry to mark, "none" when nothing needs
// doing, or null when the question should be asked.
export function singleReply(choices: ReplyChoice[], declined: boolean): ReplyChoice | "none" | null {
  if (declined || choices.length !== 1) return null;
  return choices[0].gotReply ? "none" : choices[0];
}

// Marks the one entry as the reply and writes one note for the move and the mark together
// ("Moved to Replied. Marked the Nov 21 outreach as the reply."), with "Not the reply" to undo the
// mark. If the mark is refused, the note says the move happened and why the mark did not.
export function useQuickReply() {
  const { day } = useDates();
  const notify = useNotify();
  return useCallback(
    async ({ workspaceId, companyId, choice, moved, avoid }: { workspaceId: string; companyId: string; choice: ReplyChoice; moved: string; avoid?: Element | null }) => {
      const form = new FormData();
      form.set("workspaceId", workspaceId);
      form.set("companyId", companyId);
      form.set("outreachId", choice.id);
      const result = await markReply(null, form);
      if (!result.ok) {
        notify(`${moved} ${result.error}`, "error");
        return;
      }
      notify(`${moved} Marked the ${day(choice.sentAt)} outreach as the reply.`, "ok", {
        avoid,
        action: {
          label: "Not the reply",
          onSelect: () => {
            void unmarkReply(null, form).then((undone) => notify(undone.ok ? "Reply mark taken off." : undone.error, undone.ok ? "ok" : "error"));
          },
        },
      });
    },
    [notify, day],
  );
}

type Props = {
  workspaceId: string;
  companyId: string;
  companyName: string;
  choices: ReplyChoice[];
  onDone: () => void;
  // Where focus goes when it closes, if the control that opened it is gone (a board slip that moved
  // to another column is a new element). Without it, focus goes back to whatever had it at open.
  returnFocus?: () => HTMLElement | null;
  // The company is Declined: ask whether they wrote back at all, with nothing picked.
  declined?: boolean;
};

export function ReplyPrompt({ workspaceId, companyId, companyName, choices, onDone, returnFocus, declined = false }: Props) {
  const { day, when } = useDates();
  const id = useId();
  const notify = useNotify();
  const dialog = useRef<HTMLDialogElement | null>(null);
  // What had focus when the prompt opened; it gets focus back, so focus never falls to <body>.
  const opener = useRef<Element | null>(null);
  const finish = () => {
    const before = opener.current;
    onDone();
    focusSoon(() => {
      if (document.querySelector("dialog.lg-replyask[open]")) return null;
      // <body> had focus when the opener was already gone (the phone stage menu is a sheet that
      // closes before the move returns): that is no place to go back to, so onDone's target stands.
      if (before instanceof HTMLElement && before !== document.body && before.isConnected) return before;
      return returnFocus?.() ?? null;
    });
  };
  const only = choices.length === 1;
  const prePick = only && !declined;
  const [picked, setPicked] = useState<string | null>(prePick ? choices[0].id : null);
  // A date reads "Nov 21"; the time is added only when two entries share a day.
  const days = choices.map((c) => day(c.sentAt));
  const dateOf = (c: ReplyChoice, i: number) => (days.indexOf(days[i]) !== days.lastIndexOf(days[i]) ? when(c.sentAt) : days[i]);
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, form: FormData) => {
    const result = await markReply(prev, form);
    if (result.ok) {
      notify("Marked as the reply.");
      const chosen = dialog.current?.querySelector<HTMLElement>(".lg-replyopt:has(input:checked)");
      await completeStamp(chosen, { mark: chosen?.querySelector(".lg-replyopt-stamp") });
      dialog.current?.close();
      onDone();
    }
    return result;
  }, null);

  const close = () => {
    dialog.current?.close();
    finish();
  };

  return (
    <dialog
      className="lg-dialog lg-replyask"
      aria-labelledby={`${id}-h`}
      ref={(el) => {
        dialog.current = el;
        if (el && !el.open) {
          opener.current = document.activeElement;
          el.showModal();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <form action={action} className="lg-replyask-body">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="companyId" value={companyId} />
        <h2 id={`${id}-h`} className="lg-h3">
          {declined ? "Did they answer?" : "Which outreach got the reply?"}
        </h2>
        <p className="lg-hint">
          {declined
            ? `If ${companyName} wrote back to say no, pick the entry they answered, so Stats counts it. If they never answered, skip.`
            : only
              ? `${companyName} answered. Was it this one? Stats counts it.`
              : `${companyName} answered. Pick the entry they replied to, so Stats counts it.`}
        </p>
        <fieldset className="lg-replyask-list">
          <legend className="lg-sr">Outreach on {companyName}, newest first</legend>
          <ShowMore initial={NEWEST} label="outreach entries">
            {choices.map((c, i) => (
              <label key={c.id} className="lg-replyopt">
                <input type="radio" name="outreachId" value={c.id} checked={picked === c.id} onChange={() => setPicked(c.id)} className="lg-check" />
                {/* The check that settles onto the entry once it is marked (hidden until then). */}
                <span className="lg-replyopt-stamp" aria-hidden="true">
                  <CheckIcon size={16} />
                </span>
                <span className="lg-replyopt-text">
                  <span className="lg-replyopt-when">
                    <span>
                      <time dateTime={c.sentAt.toISOString()}>{dateOf(c, i)}</time>, {CHANNEL_LABELS[c.channel]}
                    </span>
                    {c.gotReply && (
                      <span className="lg-badge lg-replied">
                        <CheckIcon size={13} />
                        Marked as a reply
                      </span>
                    )}
                  </span>
                  <span className="lg-replyopt-meta">
                    {c.senderName}
                    {c.templateName ? `, template: ${c.templateName}` : ""}
                    {c.aiDrafted ? ", from an AI draft" : ""}
                  </span>
                  {c.note && <span className="lg-replyopt-note">{c.note}</span>}
                </span>
              </label>
            ))}
          </ShowMore>
        </fieldset>
        {state && !state.ok && <ErrorLine>{state.error}</ErrorLine>}
        <div className="lg-replyask-acts">
          <button type="button" className="lg-btn" onClick={close}>
            Skip
          </button>
          <button type="submit" className="lg-btn lg-btn-primary" disabled={pending || picked === null}>
            {pending ? "Working..." : prePick ? "Yes, this one got the reply" : "Mark as the reply"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
