"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  { from: 16, say: "Still checking..." },
];

// The Claim Checker's box under a draft. The rules rerun on every keystroke; the AI's findings
// count only while the text is exactly what the AI checked, and "Check again" asks it about the
// text as edited. Both land in one list of flagged lines: the officer fixes a line the same way
// whichever of the two found it.
//
// In the demo no AI reads anything: the script knows only the drafts it wrote (and the one claim it
// planted). So there an edited draft offers no check at all.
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
  // The check mark belongs to the exact text that was checked: an edited draft, or one the AI hasn't
  // read, keeps the empty circle and says which it is. In the demo that is the script's own draft.
  const clean = fresh && check !== null && !check.error && !checking;
  const needsCheck = !running && (demo ? check === null : !fresh || (check !== null && check.error !== null));

  let summary: string;
  if (all.length > 0) summary = all.length === 1 ? "1 thing to look at" : `${all.length} things to look at`;
  else if (clean) summary = "Nothing flagged";
  else if (checking) summary = "Checking";
  else summary = check && !fresh ? "Edited since the check" : "Not checked yet";
  const tone = all.length > 0 ? "flag" : clean ? "clean" : "idle";

  // Said only when there is something to do about it.
  let status: string | null = null;
  if (!checking && check && !fresh) status = demo ? "The demo can only check its own drafts. Sign in to check your own emails." : null;
  else if (!checking && check?.error) status = `The check didn't run: ${check.error}`;

  const button = check ? "Check again" : "Check it";

  return (
    <div className="lg-claimcheck" aria-live="polite">
      <p ref={statusLine} tabIndex={-1} className="lg-cc-head" data-tone={tone}>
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

      <div className="lg-cc-part" data-empty={(all.length === 0 && !status && !checking && !needsCheck && (!state || state.ok)) || undefined}>
        {all.length > 0 && <FindingList findings={all} />}
        <p className="lg-hint" hidden={!status}>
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

    </div>
  );
}
