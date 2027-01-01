"use client";

import Link from "next/link";
import { useState } from "react";
import { SETUP_COOKIE, withSetupHidden, type SetupStep } from "@/lib/setup-steps";
import { focusSoon } from "./focus";
import { CheckIcon } from "./icons";

// The owner's checklist above the queue once the first companies are in (lib/setup.ts): what is done,
// what is left with its button, and Hide. It goes by itself when both steps are done.
const cookieNow = () => document.cookie.split("; ").find((c) => c.startsWith(`${SETUP_COOKIE}=`))?.slice(SETUP_COOKIE.length + 1);

export function SetupStrip({ workspaceId, steps }: { workspaceId: string; steps: SetupStep[] }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const hide = () => {
    document.cookie = `${SETUP_COOKIE}=${withSetupHidden(cookieNow(), workspaceId)}; path=/; max-age=31536000; samesite=lax`;
    setHidden(true);
    focusSoon("#main h1");
  };
  const done = steps.filter((s) => s.done).length;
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
          <li key={s.key} data-done={s.done || undefined}>
            <span className="lg-setup-n" aria-hidden="true">
              {s.done ? <CheckIcon size={14} /> : i + 1}
            </span>
            <span className="lg-setup-text">
              {s.title}
              {s.done && <span className="lg-sr"> (done)</span>}
            </span>
            {!s.done && (
              <Link href={s.key === "companies" ? `/${workspaceId}/import` : `/${workspaceId}/settings#set-members`} className="lg-btn lg-btn-sm">
                {s.key === "companies" ? "Import your sheet" : "Invite"}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
