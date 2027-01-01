"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ActionForm, useActionFormPending } from "@/components/action-form";
import { CHANNEL_LABELS, CHANNELS } from "@/lib/channels";
import { addDays, formatYmd, ymdMaybeYear } from "@/lib/dates";
import { NOTE_MAX } from "@/lib/limits";
import { fill, greetingName } from "@/lib/placeholders";
import type { TemplateOption } from "@/lib/templates";
import type { ActionResult } from "@/lib/validation";
import type { Channel } from "@/generated/prisma/enums";
import { ChipGroup, type ChipOption } from "./chips";
import { CopyLinkIcon } from "./icons";
import { CalendarPopover } from "./date-popover";
import { Disclosure } from "./disclosure";
import { whenDrawn } from "./focus";
import { completeStamp } from "./motion-kit";
import { ExperimentLine, experimentRunning } from "./lab/experiment-line";
import { keepNote, readKeptNote } from "./kept-note";
import "./company.css";
import "./templates.css";

// The fast log form. Logging is a channel chip, when to follow up (3, 7 or 14 days, or a picked day,
// with 7 preselected) and a note. Every choice is a real radio input drawn as a chip, and "Pick"
// opens a small ruled calendar that works from the keyboard. The form posts the same fields the
// server action has always read: channel, followUpOn, note and, under an AI draft, aiDraftId. Saving
// renews your claim and moves a Not contacted company to Contacted; the server does both. When the
// workspace has templates, a picker records which one the email was based on (templateId) and shows
// its text to copy, with the names filled in. Under an AI draft there is no picker: that email is credited to the draft.
//
// Each entry carries a key (clientKey, a UUID made in the browser and renewed after every save), so
// a double press, a retry or a second tab logs it once: the server keeps the first and answers ok to
// the rest (lib/claims.ts). Ctrl/Cmd+Enter in the note does nothing while a save is in flight.

type FollowMode = "3" | "7" | "14" | "pick";
const FOLLOW_DAYS = { "3": 3, "7": 7, "14": 14 } as const;
// The server accepts a follow-up from today to a year out.
const MAX_DAYS = 365;

// A fresh key for the next entry. randomUUID needs a secure context (https or localhost); the
// fallback builds the same version 4 shape from getRandomValues.
function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// The short form (the queue's rows, Ask Coppice) is drawn deep inside lists: their page hands it the
// workspace's templates here. Names are enough, since it only records which one was sent.
export type TemplateName = Pick<TemplateOption, "id" | "name" | "arm">;
const TemplateNames = createContext<TemplateName[]>([]);
export const TemplateNamesProvider = ({ templates, children }: { templates: TemplateName[]; children: ReactNode }) => <TemplateNames value={templates}>{children}</TemplateNames>;

type Props = {
  workspaceId: string;
  companyId: string;
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  // Today in the workspace's time zone, from the database ("2026-10-25").
  today: string;
  // Logging a letter that came from an AI draft: the log records which draft it was, and the
  // channel is email.
  aiDraftId?: string;
  initialNote?: string;
  compact?: boolean;
  label?: string;
  // The workspace's templates that are not archived, as the company page loads them (getCompanyPage in lib/companies.ts).
  templates?: TemplateOption[];
  // What fills a template in: the company's contacts (who it greets), the person logging and the club.
  fillIns?: TemplateFillIns;
  // Nothing is logged yet: a first email is likely to come from a template, so the picker starts open.
  pickFirst?: boolean;
  // A refusal that took this form off the page with it (someone else holds the company now); the
  // default writes it as a margin note (ActionForm onLost).
  onLost?: (error: string) => void;
  // The finish moment. After a save the Log button is stamped. `settleInto` (a selector for the
  // list the new entry is drawn in, e.g. "#outreach .lg-entries") stamps that entry too once the
  // fresh render brings it, so the eye follows the entry into the log. `onLogged` runs before the
  // fresh render is committed and is awaited: the queue uses it to send its row away first.
  settleInto?: string;
  onLogged?: () => Promise<void> | void;
};

export function LogOutreachForm({ workspaceId, companyId, action, today, aiDraftId, initialNote = "", compact = false, label = "Log outreach", templates = [], fillIns, pickFirst = false, onLost, settleInto, onLogged }: Props) {
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const names = useContext(TemplateNames);
  // The server action, with the finish moment around it. Nothing waits on the stamp: it plays while
  // the fresh page arrives. Only onLogged (a row leaving) is awaited, and it always resolves.
  const logAndStamp = useCallback(
    async (prev: ActionResult | null, form: FormData): Promise<ActionResult> => {
      const seen = settleInto ? new Set(Array.from(document.querySelectorAll<HTMLElement>(`${settleInto} [data-entry-id]`), (el) => el.dataset.entryId)) : null;
      const result = await action(prev, form);
      if (!result.ok) return result;
      if (!aiDraftId) keepNote(companyId, "");
      void completeStamp(wrap.current?.querySelector('button[type="submit"]'));
      if (seen && settleInto) {
        // The new entry, once the fresh render draws it at the top of the list, settles in with the
        // same stamp, a beat after the button's.
        whenDrawn(
          () => Array.from(document.querySelectorAll<HTMLElement>(`${settleInto} [data-entry-id]`)).find((el) => !seen.has(el.dataset.entryId)),
          (entry) => void completeStamp(entry),
        );
      }
      if (onLogged) await onLogged();
      else {
        // The button was disabled while saving, which drops focus to <body>: give it back once it
        // is enabled again, unless the person has moved on.
        whenDrawn(
          () => {
            const button = wrap.current?.querySelector<HTMLButtonElement>('button[type="submit"]');
            return button && !button.disabled ? button : null;
          },
          (button) => {
            if (!document.activeElement || document.activeElement === document.body) button.focus({ preventScroll: true });
          },
        );
      }
      return result;
    },
    [action, settleInto, onLogged, aiDraftId, companyId],
  );
  const followPick = useRef<HTMLInputElement | null>(null);
  const [channel, setChannel] = useState<Channel>("EMAIL");
  const [followMode, setFollowMode] = useState<FollowMode>("7");
  const [followPicked, setFollowPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Bumped after each successful log, so the template picker starts again at "No template". It is
  // controlled state that React's form reset doesn't clear, and a template left selected would
  // quietly credit the next outreach (a call, a LinkedIn message) to it.
  const [logged, setLogged] = useState(0);
  // Made on the first touch of the form (so the server render and the browser agree on an empty
  // value), then renewed after each save. The form posts whatever is in the box at submit time, so
  // two quick submits carry the same key even though the first one's success renews it.
  const [clientKey, setClientKey] = useState("");
  const ensureKey = () => {
    if (!clientKey) setClientKey(newKey());
  };

  const defaultFollow = addDays(today, 7);
  const followUpOn = followMode === "pick" ? (followPicked ?? defaultFollow) : addDays(today, FOLLOW_DAYS[followMode]);

  // The Pick chip opens its calendar on a click or on Enter or Space. Moving onto it with the arrow
  // keys only selects it, so a person can pass through the group without a popup in the way.
  const pickHandlers = {
    onClick: (event: MouseEvent<HTMLInputElement>) => {
      if (event.detail > 0) {
        setFollowMode("pick");
        setFollowPicked((d) => d ?? defaultFollow);
        setOpen(true);
      }
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setFollowMode("pick");
        setFollowPicked((d) => d ?? defaultFollow);
        setOpen(true);
      }
    },
  };

  const channelOptions: ChipOption<Channel>[] = CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABELS[c] }));
  const followOptions: ChipOption<FollowMode>[] = [
    { value: "3", label: "3 days", ariaLabel: `In 3 days, ${formatYmd(addDays(today, 3))}` },
    { value: "7", label: "7 days", ariaLabel: `In 7 days, ${formatYmd(addDays(today, 7))}` },
    { value: "14", label: "14 days", ariaLabel: `In 14 days, ${formatYmd(addDays(today, 14))}` },
    {
      value: "pick",
      label: followMode === "pick" && followPicked ? ymdMaybeYear(followPicked, today) : "Pick",
      ariaLabel: followMode === "pick" && followPicked ? `Pick a day, ${ymdMaybeYear(followPicked, today)} chosen` : "Pick a day",
      inputRef: (el) => {
        followPick.current = el;
      },
      ...pickHandlers,
    },
  ];

  return (
    <div ref={wrap} className="lg-logwrap" onFocusCapture={ensureKey} onPointerDownCapture={ensureKey}>
      <ActionForm
        action={logAndStamp}
        submitLabel={label}
        primary
        successMessage={`Outreach logged. Follow up ${ymdMaybeYear(followUpOn, today)}.`}
        onSuccess={() => {
          setLogged((n) => n + 1);
          setClientKey(newKey());
          // React resets the form's radios to their first-render choice after a save, so the chips
          // read "Email" and "7 days" again. Bring the state back to match, so the hint below and the
          // date that is posted next agree with what the chips show.
          setChannel("EMAIL");
          setFollowMode("7");
          setFollowPicked(null);
          setOpen(false);
        }}
        onLost={onLost}
        className={`lg-logform ${compact ? "lg-logform-compact" : ""}`}
      >
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="companyId" value={companyId} />
        <input type="hidden" name="followUpOn" value={followUpOn} />
        {clientKey && <input type="hidden" name="clientKey" value={clientKey} />}
        {aiDraftId && <input type="hidden" name="aiDraftId" value={aiDraftId} />}
        {aiDraftId ? <input type="hidden" name="channel" value="EMAIL" /> : <ChipGroup legend="Channel" name="channel" className="lg-chipset-even" value={channel} options={channelOptions} onChange={setChannel} />}

        <div className="lg-logrow" data-tour="log-followup">
          <ChipGroup
            legend="Follow up in"
            name={`${id}-follow`}
            className="lg-chipset-even lg-chipset-four"
            value={followMode}
            options={followOptions}
            onChange={(v) => {
              setFollowMode(v);
              if (v !== "pick") setOpen(false);
            }}
          />
          <p className="lg-hint lg-followon" aria-live="polite">
            Comes back to the queue on {ymdMaybeYear(followUpOn, today)}.
          </p>
          {open && (
            <CalendarPopover
              label="Pick the follow-up day"
              value={followUpOn}
              min={today}
              max={addDays(today, MAX_DAYS)}
              today={today}
              onPick={(ymd) => {
                setFollowPicked(ymd);
                setFollowMode("pick");
                setOpen(false);
                followPick.current?.focus();
              }}
              onClose={(restore) => {
                setOpen(false);
                if (restore) followPick.current?.focus();
              }}
            />
          )}
        </div>

        <NoteBox id={`${id}-note`} rows={compact ? 2 : 3} initialNote={initialNote} keepFor={aiDraftId ? undefined : companyId} />
        {!aiDraftId && templates.length > 0 && (
          // Keyed, so a save closes it with the rest of the form.
          <Disclosure key={logged} defaultOpen={pickFirst && logged === 0} summary="Used a template?" count={experimentRunning(templates) ? "Experiment running" : undefined} variant="inline" className="lg-tpldisc">
            <TemplatePicker id={`${id}-tpl`} templates={templates} fillIns={fillIns} />
          </Disclosure>
        )}
        {!aiDraftId && templates.length === 0 && compact && names.length > 0 && <TemplateName key={logged} id={`${id}-tpl`} templates={names} />}
      </ActionForm>
    </div>
  );
}

// The note, with Ctrl/Cmd+Enter to save. The shortcut is refused while a save is in flight (the
// button is disabled then, but requestSubmit() would not care), and between the press and the
// moment the form reports pending, so pressing it twice quickly saves once.
// `keepFor`: the company the note is kept for while it isn't logged (kept-note.tsx), so a claim that
// ends while someone types never takes their words with it.
function NoteBox({ id, rows, initialNote, keepFor }: { id: string; rows: number; initialNote: string; keepFor?: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (keepFor && box.current && !box.current.value) box.current.value = readKeptNote(keepFor);
  }, [keepFor]);
  const pending = useActionFormPending();
  const sent = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!pending) sent.current = false;
  }, [pending]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <div>
      <label className="lg-label" htmlFor={id}>
        Note
      </label>
      <textarea
        ref={box}
        id={id}
        name="note"
        className="lg-textarea"
        rows={rows}
        maxLength={NOTE_MAX}
        placeholder="What you sent or talked about"
        defaultValue={initialNote}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        onChange={keepFor ? (event) => keepNote(keepFor, event.target.value) : undefined}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (pending || sent.current) return;
            sent.current = true;
            // If no save starts (the browser refused the form), the shortcut works again shortly.
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              timer.current = null;
              sent.current = false;
            }, 3000);
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
    </div>
  );
}

// The short form's one line: which template the email came from, with no text to copy.
function TemplateName({ id, templates }: { id: string; templates: TemplateName[] }) {
  const [templateId, setTemplateId] = useState("");
  return (
    <div className="lg-tplpick">
      <TemplateSelect id={id} templates={templates} value={templateId} onChange={setTemplateId} />
    </div>
  );
}

function TemplateSelect({ id, templates, value, onChange }: { id: string; templates: TemplateName[]; value: string; onChange: (id: string) => void }) {
  return (
    <>
      <label className="lg-label" htmlFor={id}>
        Template
      </label>
      <select id={id} name="templateId" className="lg-select" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">No template</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <ExperimentLine templates={templates} selectedId={value} onUse={onChange} />
    </>
  );
}

// "Based on a template": a select of the workspace's templates and, once one is picked, its text with
// a Copy button, for pasting into your own mail. The fill-ins are already the real names: the contact
// it greets (the first one, or the one picked when there are several), the person logging and the club.
// With no contact, or one whose name is only an address, the greeting says "there", as in an AI draft.
export type TemplateFillIns = { contacts: { id: string; name: string; email: string | null }[]; senderName: string; orgName: string };

function TemplatePicker({ id, templates, fillIns }: { id: string; templates: TemplateOption[]; fillIns?: TemplateFillIns }) {
  const contacts = fillIns?.contacts ?? [];
  const [contactId, setContactId] = useState("");
  const contact = contacts.find((c) => c.id === contactId) ?? contacts[0] ?? null;
  const [templateId, setTemplateId] = useState("");
  const [copied, setCopied] = useState("");
  const chosen = templates.find((t) => t.id === templateId);
  const text = !chosen ? "" : fillIns ? fill(chosen.body, { firstName: greetingName(contact) ?? "there", senderName: fillIns.senderName, orgName: fillIns.orgName }) : chosen.body;
  const greets = chosen?.body.includes("firstName");

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Copied the template.");
    } catch {
      setCopied("Could not copy. Select the text and copy it yourself.");
    }
  };

  return (
    <div className="lg-tplpick">
      <TemplateSelect
        id={id}
        templates={templates}
        value={templateId}
        onChange={(pick) => {
          setTemplateId(pick);
          setCopied("");
        }}
      />
      {chosen && (
        <div className="lg-tplshow">
          {greets && contacts.length > 1 && (
            <label className="lg-label lg-tplto">
              Written to
              <select
                className="lg-select"
                value={contact?.id}
                onChange={(event) => {
                  setContactId(event.target.value);
                  setCopied("");
                }}
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="lg-tpltext" aria-label={`Text of ${chosen.name}`}>
            {text}
          </p>
          <div className="lg-tplshow-acts">
            <button type="button" className="lg-btn lg-btn-sm" onClick={() => copy(text)}>
              <CopyLinkIcon size={16} />
              Copy text
            </button>
            <p className="lg-hint" role="status">
              {copied || (greets && greetingName(contact) === null ? "No contact name to greet yet, so it says \"there\"." : "The names are filled in. Read it once before you send.")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
