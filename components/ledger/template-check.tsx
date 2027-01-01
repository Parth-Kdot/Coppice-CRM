"use client";

import { useEffect, useRef } from "react";
import { checkTemplate } from "@/app/(app)/[workspaceId]/settings/template-actions";
import { AiRefusal } from "./ai-refusal";
import { AiWait, useStoppable, type WaitStep } from "./ai-wait";
import { useInDemo } from "./demo-note";
import { FindingList } from "./finding-list";
import { focusSoon } from "./focus";
import { AiDraftIcon } from "./icons";
import type { TemplateCheck as Result } from "@/lib/claim-check";

// "Check with AI" in an opened template row in Settings, for owners while AI is on
// (templates-section.tsx decides). The AI reads the saved text against the verified facts; nothing
// is stored, so the result lives only on this page and shows only while the saved text is still
// the text it checked. A template with contact details is never sent: the row shows why instead
// of the button (`contactProblem`, worked out on the server with templateProblem).

type Props = { workspaceId: string; templateId: string; templateName: string; body: string; contactProblem: string | null };

// The CLAIM_CHECK route in lib/ai/client.ts: 15 seconds for the first model, 40 in all.
const WAIT: readonly WaitStep[] = [
  { from: 0, say: "Checking. This usually takes a few seconds." },
  { from: 16, say: "Still checking. The first AI model was slow, so Coppice is trying another." },
];

export function TemplateCheck({ workspaceId, templateId, templateName, body, contactProblem }: Props) {
  const demo = useInDemo();
  const { state, pending: checking, start, stop } = useStoppable<Result>(checkTemplate);
  const result = state?.ok ? state.data : null;
  const fresh = result !== null && result.body === body;
  const stale = result !== null && !fresh;

  // The button goes once a fresh result is back, so focus moves to what the AI found.
  const statusLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state && document.activeElement === document.body) focusSoon(statusLine.current);
  }, [state]);

  if (contactProblem) {
    return (
      <div className="lg-tplai">
        <p className="lg-hint">{contactProblem}</p>
      </div>
    );
  }

  let status: string | null = null;
  if (checking) status = "The AI is reading this template against your verified facts.";
  else if (stale) status = "The text changed since the AI checked it. Its findings are hidden.";
  else if (demo && fresh) status = "The demo's AI check is a sample and only knows the drafts it wrote, so it can't judge this template. Sign in to check your own.";
  else if (fresh && result.ai.length === 0) status = "The AI found no statement your verified facts don't support.";
  else if (fresh) status = result.ai.length === 1 ? "The AI found 1 statement your verified facts don't support." : `The AI found ${result.ai.length} statements your verified facts don't support.`;

  return (
    <div className="lg-tplai" aria-live="polite">
      {fresh && result.ai.length > 0 && <FindingList findings={result.ai} />}
      {status && (
        <p className="lg-hint" ref={statusLine}>
          {status}
        </p>
      )}
      {checking && <AiWait steps={WAIT} onStop={stop} />}
      {!fresh && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void start(new FormData(e.currentTarget));
          }}
          className="lg-tplai-form"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="templateId" value={templateId} />
          <button type="submit" disabled={checking} className="lg-btn lg-btn-sm" aria-label={`Check ${templateName} with AI`} aria-describedby={`tpl-${templateId}-aihint`}>
            <AiDraftIcon size={16} />
            {checking ? "Checking..." : "Check with AI"}
          </button>
          <span className="lg-hint" id={`tpl-${templateId}-aihint`}>
            Reads the saved text against your verified facts. Uses one AI credit.
          </span>
        </form>
      )}
      {state && !state.ok && !checking && <AiRefusal workspaceId={workspaceId}>{state.error}</AiRefusal>}
    </div>
  );
}
