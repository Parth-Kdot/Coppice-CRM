"use client";

import { useActionState, useEffect, useRef } from "react";
import { checkTemplate } from "@/app/(app)/[workspaceId]/settings/template-actions";
import { FindingList } from "./finding-list";
import { focusSoon } from "./focus";
import { AiDraftIcon } from "./icons";
import { QuillWait } from "./marks";
import { ErrorLine } from "./shared";
import type { TemplateCheck as Result } from "@/lib/claim-check";
import type { ActionResult } from "@/lib/validation";

// "Check with AI" in an opened template row in Settings, for owners while AI is on
// (templates-section.tsx decides). The AI reads the saved text against the verified facts; nothing
// is stored, so the result lives only on this page and shows only while the saved text is still
// the text it checked. A template with contact details is never sent: the row shows why instead
// of the button (`contactProblem`, worked out on the server with templateProblem).

type Props = { workspaceId: string; templateId: string; templateName: string; body: string; contactProblem: string | null };

export function TemplateCheck({ workspaceId, templateId, templateName, body, contactProblem }: Props) {
  const [state, action, checking] = useActionState<ActionResult<Result> | null, FormData>(checkTemplate, null);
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
      <div className="lg-tplcheck">
        <p className="lg-hint">{contactProblem}</p>
      </div>
    );
  }

  let status: string | null = null;
  if (checking) status = "The AI is reading this template against your verified facts.";
  else if (stale) status = "The text changed since the AI checked it. Its findings are hidden.";
  else if (fresh && result.ai.length === 0) status = "The AI found no statement your verified facts don't support.";
  else if (fresh) status = result.ai.length === 1 ? "The AI found 1 statement your verified facts don't support." : `The AI found ${result.ai.length} statements your verified facts don't support.`;

  return (
    <div className="lg-tplcheck" aria-live="polite">
      {fresh && result.ai.length > 0 && <FindingList findings={result.ai} />}
      {status && (
        <p className="lg-hint" ref={statusLine}>
          {status}
        </p>
      )}
      {checking && <QuillWait label="Checking..." />}
      {!fresh && (
        <form action={action} className="lg-tplcheck-form">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="templateId" value={templateId} />
          <button type="submit" disabled={checking} className="lg-btn lg-btn-sm" aria-label={`Check ${templateName} with AI`} aria-describedby={`tpl-${templateId}-aihint`}>
            <AiDraftIcon size={16} />
            {checking ? "Checking..." : "Check with AI"}
          </button>
          <span className="lg-hint" id={`tpl-${templateId}-aihint`}>
            Reads the saved text against your verified facts. Uses one AI call.
          </span>
        </form>
      )}
      {state && !state.ok && <ErrorLine>{state.error}</ErrorLine>}
    </div>
  );
}
