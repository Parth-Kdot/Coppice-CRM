"use client";

import { useActionState, useId, useState } from "react";
import { deleteAccount } from "@/app/(app)/workspaces/account-actions";
import { typedTheWords } from "@/lib/format";
import type { ActionResult } from "@/lib/validation";
import { ErrorLine } from "./shared";
import "./danger.css";

const WORD = "delete my account";

// "Delete my account" in Settings and on the workspace list. `blocked` is the reason it can't be done
// yet (the only owner of a workspace), said instead of the form. `waiting`: a workspace they deleted can
// still be restored.
export function DeleteAccountForm({ blocked, waiting = false }: { blocked: string | null; waiting?: boolean }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [state, formAction, pending] = useActionState(async (prev: ActionResult | null, data: FormData) => (await deleteAccount(prev, data)) ?? null, null);
  const matches = typedTheWords(typed, WORD);
  if (blocked) return <p className="lg-deletewhy">{blocked}</p>;
  return (
    <form
      action={formAction}
      className="lg-deleteform"
      data-form="account"
      onSubmit={(e) => {
        if (!matches || pending) e.preventDefault();
      }}
    >
      <p>
        You leave every workspace, your claims are released, and your name, email, picture, sign-ins and Ask Coppice conversations are deleted. It can&apos;t be
        undone.
      </p>
      {waiting && <p>A deleted workspace that only you could restore goes for good too.</p>}
      <p>Outreach and notes you logged stay with your club, under the name &ldquo;Former member&rdquo;.</p>
      <div>
        <label className="lg-label" htmlFor={`${id}-confirm`}>
          Type &ldquo;{WORD}&rdquo; to confirm
        </label>
        <input
          id={`${id}-confirm`}
          name="confirm"
          className="lg-input"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-describedby={`${id}-state`}
        />
      </div>
      <button type="submit" className="lg-btn lg-btn-danger" aria-disabled={!matches || pending || undefined} aria-describedby={`${id}-state`}>
        {pending ? "Deleting..." : "Delete my account"}
      </button>
      <p id={`${id}-state`} className="lg-hint">
        {matches ? "" : "The button works once the words match."}
      </p>
      {state && !state.ok && <ErrorLine>{state.error}</ErrorLine>}
    </form>
  );
}
