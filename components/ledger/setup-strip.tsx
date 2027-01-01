"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { RemoveSamples } from "@/components/importer/remove-samples";
import { SETUP_COOKIE, withSetupHidden, type SetupStep } from "@/lib/setup-steps";
import type { ActionResult } from "@/lib/validation";
import { focusSoon } from "./focus";
import { CheckIcon } from "./icons";
import { CopyInviteButton } from "./invite-form";

// The owner's checklist above the queue once the first companies are in (lib/setup.ts): what is done,
// what is left with its button, and Hide. An invitation keeps its step open until someone joins. When
// every step is done one line says so, until it is dismissed.
const cookieNow = () => document.cookie.split("; ").find((c) => c.startsWith(`${SETUP_COOKIE}=`))?.slice(SETUP_COOKIE.length + 1);

type Props = {
  workspaceId: string;
  workspaceName: string;
  // Null once every step is done.
  steps: SetupStep[] | null;
  samples: number;
  waiting: { email: string; role: "member" | "owner"; until: string } | null;
  removeSamples: (workspaceId: string) => Promise<ActionResult<{ archived: number; kept: number }>>;
};

export function SetupStrip({ workspaceId, workspaceName, steps, samples, waiting, removeSamples }: Props) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const hide = () => {
    document.cookie = `${SETUP_COOKIE}=${withSetupHidden(cookieNow(), workspaceId)}; path=/; max-age=31536000; samesite=lax`;
    setHidden(true);
    focusSoon("#main h1");
  };
  if (!steps) {
    return (
      <section className="lg-setup lg-setup-done" aria-label="Setup">
        <p>
          <CheckIcon size={16} /> <strong>Setup is done.</strong> Your companies are in and your first teammate has joined.
        </p>
        <button type="button" className="lg-linkbtn" onClick={hide}>
          Dismiss
        </button>
      </section>
    );
  }
  const done = steps.filter((s) => s.done).length;
  const actions: Record<SetupStep["key"], ReactNode> = {
    companies: (
      <Link href={`/${workspaceId}/import`} className="lg-btn lg-btn-sm">
        Import your sheet
      </Link>
    ),
    samples: <RemoveSamples workspaceId={workspaceId} remove={removeSamples} count={samples} label="Remove" />,
    invite: waiting ? (
      <CopyInviteButton {...waiting} workspaceName={workspaceName} />
    ) : (
      <Link href={`/${workspaceId}/settings#set-members`} className="lg-btn lg-btn-sm">
        Invite
      </Link>
    ),
  };
  return (
    <section className="lg-setup" aria-labelledby="setup-title" data-tour="setup">
      <div className="lg-setup-head">
        <h2 id="setup-title" className="lg-setup-title">
          Finish setting up <span className="lg-muted">{`${done} of ${steps.length} done`}</span>
        </h2>
        <button type="button" className="lg-linkbtn" onClick={hide}>
          Hide<span className="lg-sr"> the setup steps</span>
        </button>
      </div>
      <ol className="lg-setup-steps">
        {steps.map((s, i) => (
          <li key={s.key} data-step={s.key} data-done={s.done || undefined}>
            <span className="lg-setup-n" aria-hidden="true">
              {s.done ? <CheckIcon size={14} /> : i + 1}
            </span>
            <span className="lg-setup-text lg-wrap-any">
              {s.title}
              {s.done && <span className="lg-sr"> (done)</span>}
            </span>
            {!s.done && actions[s.key]}
          </li>
        ))}
      </ol>
    </section>
  );
}
