"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AiRefusal } from "./ai-refusal";
import { AiWait, useStoppable, type WaitStep } from "./ai-wait";
import { useInDemo } from "./demo-note";
import { FindingList } from "./finding-list";
import { AiDraftIcon, WarningIcon } from "./icons";
import { focusSoon } from "./focus";
import { Tick } from "./marks";
import type { DraftCheck } from "@/lib/claim-check";
import { checkRules, type RuleContext } from "@/lib/claim-rules";
import type { ActionResult } from "@/lib/validation";
import "./company.css";

// What the box needs from the draft panel (components/draft-panel.tsx), which spreads its own props
// into it: the workspace, the rules' context, the check action, and the draft being checked.
type Props = {
  workspaceId: string;
  rules: RuleContext;
  actions: { check: (prev: ActionResult<DraftCheck> | null, form: FormData) => Promise<ActionResult<DraftCheck>> };
  draftId: string;
  subject: string;
  body: string;
  initial: DraftCheck | null;
  // The check that follows new drafts is still on its way (components/draft-panel.tsx).
  running?: boolean;
  n: number;
};

// The CLAIM_CHECK route in lib/ai/client.ts: 15 seconds for the first model, 40 in all.
const WAIT: readonly WaitStep[] = [
  { from: 0, say: "Checking. This usually takes a few seconds." },
  { from: 16, say: "Still checking. The first AI model was slow, so Coppice is trying another." },
];

// The text with each flagged quote underlined, so the officer sees what to check in context.
function Flagged({ text, quotes }: { text: string; quotes: string[] }) {
  const spans: { start: number; end: number }[] = [];
  for (const q of quotes) {
    if (!q) continue;
    let from = 0;
    for (;;) {
      const at = text.indexOf(q, from);
      if (at < 0) break;
      spans.push({ start: at, end: at + q.length });
      from = at + q.length;
    }
  }
  spans.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  const parts: ReactNode[] = [];
  let cursor = 0;
  merged.forEach((s, i) => {
    if (s.start > cursor) parts.push(text.slice(cursor, s.start));
    parts.push(
      <mark key={i} className="lg-flag">
        {text.slice(s.start, s.end)}
      </mark>,
    );
    cursor = s.end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

// The Claim Checker's box under a draft. The rules rerun on every keystroke; the AI's findings
// count only while the text is exactly what the AI checked, and "Check again" asks it about the
// text as edited. Rule findings and AI findings sit in their own parts, so it is always clear which
// is which.
//
// In the demo no AI reads anything: the script knows only the drafts it wrote (and the one claim it
// planted). So there the box never says a text passed, and an edited draft offers no check at all.
export function ClaimCheck({ draftId, subject, body, initial, running = false, n, ...props }: Props) {
  const demo = useInDemo();
  // "Check again" on this page wins over the check that came with the draft.
  const [asked, setCheck] = useState<DraftCheck | null>(null);
  const check = asked ?? initial;
  const { state, pending, start, stop } = useStoppable<DraftCheck>(async (prev, form) => {
    const result = await props.actions.check(prev, form);
    if (result.ok) setCheck(result.data);
    return result;
  });
  const checking = pending || running;
  // "Check again" is disabled, then gone, once the check is back: focus goes to what it found.
  const statusLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state && document.activeElement === document.body) focusSoon(statusLine.current);
  }, [state]);

  const fresh = check !== null && check.subject === subject && check.body === body;
  const ruleFindings = useMemo(() => checkRules(`${subject}\n${body}`, props.rules), [subject, body, props.rules]);
  const aiFindings = fresh && check ? check.ai : [];
  const all = [...ruleFindings, ...aiFindings];
  const aiRan = !demo && fresh && check !== null && !check.error;
  // The check mark belongs to the exact text that was checked: an edited draft, or one the AI hasn't
  // read, keeps the empty circle and says which it is. In the demo that is the script's own draft.
  const clean = fresh && check !== null && !check.error && !checking;
  const needsCheck = !running && (demo ? check === null : !fresh || (check !== null && check.error !== null));

  let summary: string;
  if (all.length > 0) summary = all.length === 1 ? "1 thing to look at" : `${all.length} things to look at`;
  else if (clean) summary = "Nothing to look at";
  else if (checking) summary = "Checking";
  else summary = check && !fresh ? "Edited since the AI check" : "Not checked by AI yet";
  const tone = all.length > 0 ? "flag" : clean ? "clean" : "idle";

  let status: string;
  if (checking) status = "The AI is reading this draft against your verified facts and this company's history. You can use the draft meanwhile.";
  else if (!check) status = "The AI hasn't checked this yet.";
  else if (demo && !fresh) status = "The demo's AI check is a sample and only knows the drafts it wrote, so it can't judge your edits. Sign in to check your own emails.";
  else if (demo && !check.error) status = aiFindings.length > 0 ? "A sample of what the AI check finds. Nothing was sent to an AI provider." : "The demo's AI check is a sample. It has nothing to show on this draft, which doesn't mean every line is true.";
  else if (!fresh) status = "You've edited this since the AI checked it. Its earlier findings are hidden.";
  else if (check.error) status = `The AI check didn't run: ${check.error}`;
  else status = "The AI checked this exact text.";

  const button = check ? "Check again with AI" : "Check with AI";

  return (
    <div className="lg-claimcheck" aria-live="polite">
      <p className="lg-cc-head" data-tone={tone}>
        {tone === "clean" ? (
          <Tick size={18} />
        ) : tone === "flag" ? (
          <WarningIcon size={18} />
        ) : (
          <svg width={18} height={18} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true" focusable="false">
            <circle cx="9" cy="9" r="5.5" />
          </svg>
        )}
        <span className="lg-cc-title">Fact check</span>
        <span className="lg-cc-sum">{summary}</span>
      </p>

      <div className="lg-cc-part">
        <p className="lg-cc-label">
          <strong>Rules</strong>
          <span className="lg-hint">Run as you type</span>
        </p>
        {ruleFindings.length > 0 ? <FindingList findings={ruleFindings} /> : <p className="lg-hint">No numbers, links or &ldquo;we worked together before&rdquo; lines that your fact sheet can&apos;t back up.</p>}
      </div>

      <div className="lg-cc-part">
        <p className="lg-cc-label">
          <strong>AI check</strong>
          <span className="lg-hint">Reads against facts and history</span>
        </p>
        {aiFindings.length > 0 && <FindingList findings={aiFindings} />}
        {aiRan && aiFindings.length === 0 && <p className="lg-hint">{ruleFindings.length > 0 ? "The AI found nothing beyond what the rules flagged above." : "The AI found no statement the facts don't support."}</p>}
        <p className="lg-hint mt-1" ref={statusLine}>
          {status}
        </p>
        {checking && <AiWait steps={WAIT} onStop={pending ? stop : undefined} />}
        {needsCheck && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void start(new FormData(e.currentTarget));
            }}
            className="lg-cc-actions"
          >
            <input type="hidden" name="workspaceId" value={props.workspaceId} />
            <input type="hidden" name="draftId" value={draftId} />
            <input type="hidden" name="subject" value={subject} />
            <input type="hidden" name="body" value={body} />
            <button type="submit" disabled={checking} className="lg-btn lg-btn-sm" aria-label={`${button}, draft ${n}`}>
              <AiDraftIcon size={16} />
              {checking ? "Checking..." : button}
            </button>
          </form>
        )}
        {state && !state.ok && !pending && <AiRefusal workspaceId={props.workspaceId}>{state.error}</AiRefusal>}
      </div>

      {all.length > 0 && (
        <div className="lg-preview" role="group" aria-label={`Draft ${n} with flagged lines underlined`}>
          <p className="lg-hint">Read-through, flagged lines underlined</p>
          <p className="lg-preview-text">
            <Flagged text={`${subject}\n\n${body}`} quotes={all.map((f) => f.quote)} />
          </p>
        </div>
      )}
    </div>
  );
}
