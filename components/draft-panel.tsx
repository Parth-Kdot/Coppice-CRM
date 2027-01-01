"use client";

import Link from "next/link";
import { type Ref, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AiRefusal } from "@/components/ledger/ai-refusal";
import { AiWait, useStoppable, type WaitStep } from "@/components/ledger/ai-wait";
import { DemoAiNote, useInDemo } from "@/components/ledger/demo-note";
import { AiDraftIcon, CheckIcon, CopyLinkIcon, ExternalIcon } from "@/components/ledger/icons";
import { ChipGroup, type ChipOption } from "@/components/ledger/chips";
import { ClaimCheck } from "@/components/ledger/draft-check";
import { ExperimentLine } from "@/components/ledger/lab/experiment-line";
import { LogOutreachForm } from "@/components/ledger/log-form";
import { focusSoon } from "@/components/ledger/focus";
import { useNotify } from "@/components/ledger/providers";
import { ErrorLine } from "@/components/ledger/shared";
import type { DraftKind } from "@/generated/prisma/enums";
import type { DraftCheck } from "@/lib/claim-check";
import type { RuleContext } from "@/lib/claim-rules";
import { composeLinks } from "@/lib/compose-links";
import type { DraftView } from "@/lib/drafts";
import { creditsUsedUp } from "@/lib/ai/messages";
import type { TemplateOption } from "@/lib/templates";
import { DRAFT_NOTE_MAX } from "@/lib/limits";
import type { ActionResult } from "@/lib/validation";
import "@/components/ledger/company.css";

type Contact = { id: string; name: string; title: string | null; email: string | null };

type Props = {
  workspaceId: string;
  companyId: string;
  contacts: Contact[];
  // Follow-up is preselected once any outreach is logged.
  hasOutreach: boolean;
  factCount: number;
  // The workspace's AI calls in the last 30 days and its limit, from aiUsage().
  usage: { used: number; limit: number };
  // Your drafts in the last 24 hours and the daily limit (lib/ai/run.ts draftsToday).
  daily: { used: number; limit: number };
  // Your latest drafts for this company, so they survive a reload.
  initialDrafts: DraftView[];
  // Today in the workspace's time zone, from the database, for the follow-up date box.
  today: string;
  // What the Claim Checker's rules accept: numbers from verified facts, the company's website, and
  // this company's accepted research and logged history (RuleContext.support).
  rules: RuleContext;
  // Templates a draft can be based on (not archived). Their text goes to the AI, masked like a note.
  templates?: TemplateOption[];
  actions: {
    draft: (prev: ActionResult<DraftView[]> | null, form: FormData) => Promise<ActionResult<DraftView[]>>;
    check: (prev: ActionResult<DraftCheck> | null, form: FormData) => Promise<ActionResult<DraftCheck>>;
    logOutreach: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  };
};

// "Draft an email": asks the AI for two drafts, then shows each one editable, with Copy and links
// that open it in Gmail, Outlook or the default mail app. Nothing is sent from here.
export function DraftPanel(props: Props) {
  const id = useId();
  const notify = useNotify();
  // The last Draft click that failed, with the note typed for it. If that click lost the claim to
  // someone else, the page refresh that follows removes this panel, and with it the message and
  // the note; so on the way out they are written as a margin note instead, and focus goes to the
  // page's heading rather than falling to the page itself.
  // Only right after the click (the refresh comes within seconds), not when leaving the page later.
  const lastFailure = useRef<{ error: string; note: string; at: number } | null>(null);
  const { state, pending, stopped, start, stop } = useStoppable<DraftView[]>(async (prev, form) => {
    const result = await props.actions.draft(prev, form);
    lastFailure.current = result.ok ? null : { error: result.error, note: String(form.get("note") ?? "").trim(), at: Date.now() };
    return result;
  });
  useEffect(
    () => () => {
      const failed = lastFailure.current;
      if (!failed || Date.now() - failed.at > 15_000) return;
      notify(failed.note ? `${failed.error} Your note was: "${failed.note}"` : failed.error, "error");
      focusSoon("h1");
    },
    [notify],
  );
  // The Draft button is disabled while drafting, so the browser drops focus to the page. When the
  // answer comes back, focus goes to the first draft, or back to the button after a failure.
  const letters = useRef<HTMLDivElement>(null);
  const draftButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!state || document.activeElement !== document.body) return;
    focusSoon(state.ok ? () => letters.current?.querySelector<HTMLElement>("h3") ?? null : draftButton.current);
  }, [state]);
  const checks = useNewChecks(props.workspaceId, state?.ok ? state.data : null);
  // A first draft claims the company, and the refresh that brings the letters also adds the Log
  // outreach card above this panel, which would push it down the page. So while drafting, the
  // panel's place on screen is noted (again on every scroll), and when the answer lands the page
  // scrolls by however far the panel moved: it stays where the reader was looking, and the new
  // card sits above it. With nothing added above, the panel doesn't move and nothing scrolls.
  const section = useRef<HTMLElement>(null);
  const topWhileDrafting = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!pending) return;
    const note = () => {
      topWhileDrafting.current = section.current?.getBoundingClientRect().top ?? null;
    };
    note();
    window.addEventListener("scroll", note, { passive: true });
    window.addEventListener("resize", note);
    return () => {
      window.removeEventListener("scroll", note);
      window.removeEventListener("resize", note);
    };
  }, [pending]);
  useLayoutEffect(() => {
    const before = topWhileDrafting.current;
    topWhileDrafting.current = null;
    if (before === null || !state?.ok || !section.current) return;
    const moved = section.current.getBoundingClientRect().top - before;
    if (Math.abs(moved) >= 1) window.scrollBy(0, moved);
  }, [state]);
  // The newest drafts there are: the last click's, or ones the page brought since (a click you
  // stopped waiting for can still finish).
  const onPage = props.initialDrafts;
  const drafts = state?.ok && !(onPage.length > 0 && onPage[0].createdAt > state.data[0].createdAt) ? state.data : onPage;
  const [kind, setKind] = useState<DraftKind>(props.hasOutreach ? "FOLLOW_UP" : "FIRST_TOUCH");
  // The template picked in "Base it on" (nothing at first), so the running experiment's "Use it" can pick one.
  const [baseOn, setBaseOn] = useState("");
  const inDemo = useInDemo();
  const limitReached = props.usage.used >= props.usage.limit;
  // The server refuses the 41st draft of the day too; this says so before the click.
  const dailyReached = props.daily.used >= props.daily.limit;

  const kindOptions: ChipOption<DraftKind>[] = [
    { value: "FIRST_TOUCH", label: "First email" },
    { value: "FOLLOW_UP", label: "Follow-up" },
  ];

  return (
    <section ref={section} id="draft-email" className="lg-draftpanel" aria-labelledby={`${id}-h`}>
      <div className="lg-draft-head">
        <h2 id={`${id}-h`} className="lg-h2">
          Draft an email
        </h2>
        <p className="lg-hint">
          {inDemo ? (
            "Two sample drafts. The second has one line the fact check catches, to show how it works."
          ) : (
            <>
              Two drafts built only from verified facts, opened in your own mail. Uses 2 of your workspace&apos;s AI credits: one to write them, one to
              fact-check them ({props.usage.used} of {props.usage.limit} used in the last 30 days).
            </>
          )}
        </p>
        <DemoAiNote />
      </div>

      {/* Sent by hand, so what was typed stays in the form for the next try. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void start(new FormData(e.currentTarget));
        }}
        className="lg-draftform"
      >
        <input type="hidden" name="workspaceId" value={props.workspaceId} />
        <input type="hidden" name="companyId" value={props.companyId} />
        <div className="lg-draftside">
          <ChipGroup legend="Kind of email" name="kind" value={kind} options={kindOptions} onChange={setKind} />
          <div>
            <label className="lg-label" htmlFor={`${id}-to`}>
              Send to
            </label>
            <select id={`${id}-to`} name="contactId" defaultValue={props.contacts[0]?.id ?? ""} className="lg-select">
              <option value="">No contact yet (greets &quot;Hi there&quot;)</option>
              {props.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.title && `, ${c.title}`}
                  {!c.email && " (no email)"}
                </option>
              ))}
            </select>
          </div>
          {(props.templates?.length ?? 0) > 0 && (
            <div>
              <label className="lg-label" htmlFor={`${id}-tpl`}>
                Base it on
              </label>
              <select id={`${id}-tpl`} name="templateId" value={baseOn} onChange={(e) => setBaseOn(e.target.value)} className="lg-select">
                <option value="">No template, just the facts</option>
                {props.templates?.map((t) => (
                  <option key={t.id} value={t.id}>
                    Template: {t.name}
                  </option>
                ))}
              </select>
              <ExperimentLine templates={props.templates ?? []} selectedId={baseOn} onUse={setBaseOn} />
            </div>
          )}
        </div>
        <div className="lg-draftnote">
          <label className="lg-label" htmlFor={`${id}-note`}>
            Note for the AI
          </label>
          <textarea
            id={`${id}-note`}
            name="note"
            className="lg-textarea"
            rows={3}
            maxLength={DRAFT_NOTE_MAX}
            placeholder={inDemo ? "Optional: what to emphasize. Nothing is sent to an AI provider in the demo." : "Optional: what to emphasize. No names or emails; this goes to an AI provider (see Settings)."}
          />
        </div>
        <div className="lg-draftgo">
          <button ref={draftButton} type="submit" disabled={pending || limitReached || dailyReached} className="lg-btn lg-btn-primary">
            <AiDraftIcon size={18} />
            {/* Both labels share one cell, so the button keeps its width and the hints beside it
                don't rewrap when drafting starts or ends. The hidden one is out of the
                accessibility tree. The wait line below says how long it takes. */}
            <span className="lg-btn-stack">
              <span data-shown={!pending}>Draft two emails</span>
              <span data-shown={pending}>Drafting...</span>
            </span>
          </button>
          <p className="lg-hint lg-draft-daily">
            Your drafts today: {props.daily.used} of {props.daily.limit}
          </p>
          <p className="lg-hint">
            Drafting claims this company for you. The AI only uses facts verified on the{" "}
            <Link href={`/${props.workspaceId}/facts`} className="lg-link">
              fact sheet
            </Link>{" "}
            ({props.factCount})
            {props.factCount === 0 ? ", and there are none yet, so drafts won't say anything specific about your org." : "."}
          </p>
        </div>
        {dailyReached && !limitReached && (
          <div className="lg-draftlimit">
            <ErrorLine>You&apos;ve made {props.daily.limit} drafts in the last 24 hours. Try again tomorrow.</ErrorLine>
          </div>
        )}
        {limitReached && (
          <div className="lg-draftlimit">
            <AiRefusal workspaceId={props.workspaceId}>{creditsUsedUp(props.usage.used, props.usage.limit)}</AiRefusal>
          </div>
        )}
        {/* A refusal for the limit a line above already states isn't said twice. */}
        {state && !state.ok && !pending && !(limitReached && state.error.startsWith("AI credits are used up")) && !(dailyReached && /drafts in the last 24 hours/.test(state.error)) && (
          <div className="lg-draftlimit">
            <AiRefusal workspaceId={props.workspaceId}>{state.error}</AiRefusal>
          </div>
        )}
        {stopped && (
          <p className="lg-hint lg-draftlimit" role="status">
            You can carry on. If the drafts still get written, they appear here, and the company is yours either way.
          </p>
        )}
      </form>

      <DraftLetters {...props} pending={pending} drafts={drafts} checks={checks} onStop={stop} lettersRef={letters} />
    </section>
  );
}

// The DRAFT route in lib/ai/client.ts: 20 seconds for the first model, then others, a minute in all.
const WAIT: readonly WaitStep[] = [
  { from: 0, say: "Writing two drafts. This usually takes 10 to 20 seconds." },
  { from: 21, say: "Still writing. The first AI model was slow, so Coppice is trying another." },
  { from: 45, say: "Still waiting. Coppice gives up after a minute, and a try that gets no answer uses no credit." },
];

// The fact check of the drafts a click just brought, asked for once they are on screen. null while it
// runs; a draft with no entry was never asked about (it came with the page).
type NewChecks = Record<string, DraftCheck | null>;

function useNewChecks(workspaceId: string, drafts: DraftView[] | null): NewChecks {
  const [checks, setChecks] = useState<NewChecks>({});
  const asked = useRef<DraftView[] | null>(null);
  useEffect(() => {
    if (!drafts || asked.current === drafts) return;
    asked.current = drafts;
    const draftIds = drafts.map((d) => d.id);
    const settle = (found: Record<string, DraftCheck>) =>
      setChecks(Object.fromEntries(drafts.map((d) => [d.id, found[d.id] ?? { subject: d.subject, body: d.body, ai: [], error: "Coppice couldn't reach the server." }])));
    setChecks(Object.fromEntries(draftIds.map((id) => [id, null])));
    fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/draft-check`, {
      method: "POST",
      redirect: "manual",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ draftIds }),
    })
      .then(async (response) => settle(response.ok ? ((await response.json()) as { checks: Record<string, DraftCheck> }).checks : {}))
      .catch(() => settle({}));
  }, [drafts, workspaceId]);
  return checks;
}

type LettersProps = Props & { pending: boolean; drafts: DraftView[]; checks?: NewChecks; onStop?: () => void; lettersRef?: Ref<HTMLDivElement> };

// The letters area under the form, drawn so nothing on the page moves when the two drafts arrive.
// The wait line has a slot above the letters whose height is kept even when the line is gone, so
// showing or hiding it moves nothing. With no letters yet, a Draft click puts two placeholder
// cards where the letters will land, sized like real ones in company.css. With earlier letters on
// screen, they stay readable and copyable while the new ones are written.
export function DraftLetters({ pending, drafts, checks = {}, onStop, lettersRef, ...props }: LettersProps) {
  if (drafts.length === 0 && !pending) return null;
  return (
    <>
      <div className="lg-letters-slot">{pending && <AiWait steps={WAIT} onStop={onStop} />}</div>
      <div className="lg-letters" ref={lettersRef}>
        {drafts.length === 0 ? (
          <>
            <div className="lg-letter lg-letter-wait" aria-hidden="true" />
            <div className="lg-letter lg-letter-wait" aria-hidden="true" />
          </>
        ) : (
          drafts.map((draft, i) => <DraftCard key={draft.id} draft={draft} check={checks[draft.id] ?? draft.check} checking={checks[draft.id] === null} index={i} {...props} />)
        )}
      </div>
    </>
  );
}

type CardProps = Props & { draft: DraftView; check: DraftCheck | null; checking: boolean; index: number };

// About how many characters fit on one line of the body box, to give it as many rows as the email
// has lines (a browser with field-sizing fits it exactly, company.css).
const LINE = 62;
const rowsFor = (body: string) => Math.min(24, 1 + body.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / LINE)), 0));

function DraftCard({ draft, check, checking, index, ...props }: CardProps) {
  const id = useId();
  const n = index + 1;
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [copied, setCopied] = useState("");
  const [sentOpen, setSentOpen] = useState(false);
  const links = composeLinks({ to: draft.to, subject, body });

  const copy = async (what: "subject" | "body", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`Copied the ${what}.`);
    } catch {
      setCopied(`Could not copy. Select the ${what} and copy it yourself.`);
    }
  };

  return (
    <article className="lg-letter" aria-labelledby={`${id}-title`}>
      <header className="lg-letter-head">
        <h3 id={`${id}-title`} className="lg-h3">
          {draft.angle}
        </h3>
        <p className="lg-letter-no lg-tag">Draft {n}</p>
      </header>
      <p className="lg-hint lg-letter-to">{draft.to ? `To: ${draft.to}` : "To: no email on file; add it in the mail app"}</p>

      <div>
        <label className="lg-label" htmlFor={`${id}-subject`}>
          Draft {n} subject
        </label>
        <input id={`${id}-subject`} className="lg-input" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="mt-3">
        <label className="lg-label" htmlFor={`${id}-body`}>
          Draft {n} body
        </label>
        <textarea id={`${id}-body`} className="lg-textarea lg-letter-bodybox" rows={rowsFor(draft.body)} value={body} onChange={(e) => setBody(e.target.value)} />
        <p className="lg-hint mt-1">Read it through and fix anything before you send it.</p>
      </div>

      <div className="lg-letter-send">
        <div className="lg-send-row">
          <span className="lg-send-label">Open in</span>
          <a className="lg-btn lg-btn-sm" href={links.gmail} target="_blank" rel="noopener noreferrer">
            Gmail
            <ExternalIcon size={14} />
          </a>
          <a className="lg-btn lg-btn-sm" href={links.outlook} target="_blank" rel="noopener noreferrer">
            Outlook
            <ExternalIcon size={14} />
          </a>
          <a className="lg-btn lg-btn-sm" href={links.mailto}>
            Mail app
          </a>
        </div>
        <div className="lg-send-row">
          <span className="lg-send-label">Copy</span>
          <button type="button" className="lg-btn lg-btn-sm" onClick={() => copy("subject", subject)}>
            <CopyLinkIcon size={16} />
            Subject
          </button>
          <button type="button" className="lg-btn lg-btn-sm" onClick={() => copy("body", body)}>
            <CopyLinkIcon size={16} />
            Body
          </button>
        </div>
        <p className="lg-hint lg-send-status" role="status">
          {copied}
          {!links.bodyIncluded && " This email is too long to fit in a link. Copy the body and paste it in."}
        </p>
      </div>

      <ClaimCheck draftId={draft.id} subject={subject} body={body} initial={check} running={checking} n={n} {...props} />

      <details className="lg-sent" onToggle={(e) => setSentOpen(e.currentTarget.open)}>
        <summary>
          <CheckIcon size={16} />I sent it
        </summary>
        <div className="lg-sentlog">
          <p className="lg-hint mb-3">Logs the email on this company, renews your claim and sets when it comes back to the queue.</p>
          {sentOpen && (
            <LogOutreachForm
              workspaceId={props.workspaceId}
              companyId={props.companyId}
              action={props.actions.logOutreach}
              today={props.today}
              aiDraftId={draft.id}
              initialNote={`Sent: ${subject}`}
              compact
              label={`Log outreach for draft ${n}`}
            />
          )}
        </div>
      </details>
    </article>
  );
}
