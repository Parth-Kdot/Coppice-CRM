"use client";

import { useMemo, useState } from "react";
import { checkTemplateRules } from "@/lib/claim-rules";
import { TEMPLATE_LIMITS } from "@/lib/limits";
import { FindingList } from "./finding-list";

// A template's name and text boxes. They hold their own values, so a refused save (an unknown
// placeholder, a name already taken) leaves what was typed in place instead of clearing the form.

const PLACEHOLDER_HINT = "Use {{firstName}}, {{senderName}} and {{orgName}} for the names. Those three are the only placeholders.";

// `bodyLocked`: the text can be read but not changed (a template in a running experiment).
// `factNumbers`: the numbers in the verified facts. When given, the Claim Checker's rules run on
// the text as it is typed and list what to check. They are warnings only: the save goes ahead.
type Props = { idPrefix: string; name?: string; body?: string; bodyLocked?: boolean; factNumbers?: readonly string[] };

export function TemplateInputs({ idPrefix, name = "", body = "", bodyLocked = false, factNumbers }: Props) {
  const [nameValue, setName] = useState(name);
  const [bodyValue, setBody] = useState(body);
  const checking = factNumbers !== undefined && !bodyLocked;
  const findings = useMemo(() => (checking ? checkTemplateRules(bodyValue, factNumbers) : []), [checking, bodyValue, factNumbers]);
  return (
    <>
      <div>
        <label className="lg-label" htmlFor={`${idPrefix}-name`}>
          Name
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
          Text
        </label>
        <textarea
          id={`${idPrefix}-body`}
          name="body"
          required
          maxLength={TEMPLATE_LIMITS.body}
          rows={6}
          value={bodyValue}
          onChange={(e) => setBody(e.target.value)}
          readOnly={bodyLocked}
          aria-describedby={checking ? `${idPrefix}-hint ${idPrefix}-check` : `${idPrefix}-hint`}
          className="lg-textarea"
        />
        <p id={`${idPrefix}-hint`} className="lg-hint mt-1">
          {bodyLocked ? "The text is fixed while its experiment runs. The name can still change." : PLACEHOLDER_HINT}
        </p>
        {checking && (
          <div id={`${idPrefix}-check`} className="lg-tplcheck">
            <p className="lg-tplcheck-title">Before you save</p>
            {findings.length > 0 ? <FindingList findings={findings} /> : <p className="lg-hint">Nothing to fix. No numbers, links or &ldquo;we worked together before&rdquo; lines that your fact sheet can&apos;t back up.</p>}
          </div>
        )}
      </div>
    </>
  );
}
