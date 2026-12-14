"use client";

import { useMemo, useRef, useState } from "react";
import { checkTemplateRules } from "@/lib/claim-rules";
import { TEMPLATE_LIMITS } from "@/lib/limits";
import { FindingList } from "./finding-list";

// A template's name and text boxes. They hold their own values, so a refused save (an unknown
// placeholder, a name already taken) leaves what was typed in place instead of clearing the form.

// The three fill-ins, in plain words. A press writes the placeholder where the cursor is.
const FILL_INS = [
  { key: "{{firstName}}", label: "Their first name" },
  { key: "{{senderName}}", label: "Your name" },
  { key: "{{orgName}}", label: "Club name" },
] as const;
const FILL_IN_HINT = "Fill-ins become the real names when an officer uses the template. Press one to add it where your cursor is.";

// `bodyLocked`: the text can be read but not changed (a template in a running experiment).
// `factNumbers`: the numbers in the verified facts. When given, the Claim Checker's rules run on
// the text as it is typed and list what to check. They are warnings only: the save goes ahead.
type Props = { idPrefix: string; name?: string; body?: string; bodyLocked?: boolean; factNumbers?: readonly string[] };

export function TemplateInputs({ idPrefix, name = "", body = "", bodyLocked = false, factNumbers }: Props) {
  const [nameValue, setName] = useState(name);
  const [bodyValue, setBody] = useState(body);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  // Writes the placeholder at the cursor (or over the selection), then puts the cursor after it.
  const insert = (key: string) => {
    const box = bodyRef.current;
    if (!box) return;
    const start = box.selectionStart ?? bodyValue.length;
    const end = box.selectionEnd ?? start;
    const next = bodyValue.slice(0, start) + key + bodyValue.slice(end);
    if (next.length > TEMPLATE_LIMITS.body) return;
    setBody(next);
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(start + key.length, start + key.length);
    });
  };
  const checking = factNumbers !== undefined && !bodyLocked;
  const findings = useMemo(() => (checking ? checkTemplateRules(bodyValue, factNumbers) : []), [checking, bodyValue, factNumbers]);
  return (
    <>
      <div>
        <label className="lg-label" htmlFor={`${idPrefix}-name`}>
          Template name
        </label>
        <input
          id={`${idPrefix}-name`}
          name="name"
          required
          maxLength={TEMPLATE_LIMITS.name}
          value={nameValue}
          onChange={(e) => setName(e.target.value)}
          className="lg-input"
        />
      </div>
      <div>
        <label className="lg-label" htmlFor={`${idPrefix}-body`}>
          Email text
        </label>
        <textarea
          id={`${idPrefix}-body`}
          name="body"
          required
          maxLength={TEMPLATE_LIMITS.body}
          ref={bodyRef}
          rows={6}
          value={bodyValue}
          onChange={(e) => setBody(e.target.value)}
          readOnly={bodyLocked}
          aria-describedby={checking ? `${idPrefix}-hint ${idPrefix}-check` : `${idPrefix}-hint`}
          className="lg-textarea"
        />
        {bodyLocked ? (
          <p id={`${idPrefix}-hint`} className="lg-hint mt-1">
            The text is fixed while its experiment runs. The name can still change.
          </p>
        ) : (
          <div className="lg-fillins">
            <p id={`${idPrefix}-hint`} className="lg-hint">
              {FILL_IN_HINT}
            </p>
            <div className="lg-fillins-row" role="group" aria-label="Add a fill-in">
              {FILL_INS.map((f) => (
                <button key={f.key} type="button" className="lg-fillin" onClick={() => insert(f.key)} aria-label={`Add ${f.label.toLowerCase()} (${f.key})`}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Only once there is text to look at: an empty box has nothing to fix yet. */}
        {checking && bodyValue.trim() !== "" && (
          <div id={`${idPrefix}-check`} className="lg-tplcheck" aria-live="polite">
            <p className="lg-tplcheck-title">Before you save</p>
            {findings.length > 0 ? <FindingList findings={findings} /> : <p className="lg-hint">No numbers, links or &ldquo;we worked together before&rdquo; lines that your fact sheet can&apos;t back up.</p>}
          </div>
        )}
      </div>
    </>
  );
}
