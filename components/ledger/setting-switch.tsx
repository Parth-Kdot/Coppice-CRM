"use client";

import Link from "next/link";
import { useId, useState, useTransition, type ReactNode } from "react";
import { completeStamp } from "./motion-kit";
import { useConfirm, useNotify } from "./providers";
import { NOW_OFFICER } from "@/lib/messages";
import type { ActionResult } from "@/lib/validation";

// One on/off setting that saves the moment it is switched, with no separate Save: Settings > AI's
// "AI for this workspace". A real button with role="switch", so it is one Tab stop and Space or
// Enter flips it. The switch moves at once; if the save is refused it moves back and says why.
//
//   fields   the other values the action needs, sent as they are (the workspace, the AI limit).
//   confirmOn   asks first, in the page's own dialog, before it is switched on (never before off).
//   onText / offText   what the status line says after a save.
//   tourHref a link offered after it is switched on (the AI tour), or null.

type Props = {
  title: string;
  description: ReactNode;
  enabled: boolean;
  fields: Record<string, string>;
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  confirmOn?: { title: string; message: string; confirmLabel: string };
  onText: string;
  offText: string;
  tourHref?: string | null;
  // Shown under the description while it is on and the tour hasn't been taken (not only right after
  // switching), so an owner who switched it on earlier still finds the tour.
  tourLabel?: string;
  dataTour?: string;
  // The description already says what on and off mean: the status after a save is only read out.
  quiet?: boolean;
};

export function SettingSwitch({ title, description, enabled, fields, action, confirmOn, onText, offText, tourHref = null, tourLabel = "Take the AI tour", dataTour, quiet = false }: Props) {
  const id = useId();
  const confirm = useConfirm();
  const notify = useNotify();
  const [on, setOn] = useState(enabled);
  // A new value from the server (another owner, a refresh) wins while nothing is being saved.
  const [seen, setSeen] = useState(enabled);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  if (enabled !== seen && !pending) {
    setSeen(enabled);
    setOn(enabled);
  }

  const flip = async () => {
    if (pending) return;
    const next = !on;
    if (next && confirmOn && !(await confirm(confirmOn))) return;
    setOn(next);
    setStatus(null);
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    if (next) form.set("enabled", "on");
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await action(null, form);
      } catch {
        result = { ok: false, error: "Couldn't save just now. Try again." };
      }
      if (result.ok) {
        setStatus({ text: next ? onText : offText });
        requestAnimationFrame(() => void completeStamp(document.getElementById(`${id}-status`)));
      } else {
        setOn(!next);
        setStatus({ text: result.error, error: true });
        // The page is redrawn without this switch: the reason must outlive it.
        if (result.error === NOW_OFFICER) notify(result.error, "error");
      }
    });
  };

  return (
    <div className="lg-setswitch" data-on={on || undefined} data-tour={dataTour}>
      <div className="lg-setswitch-head">
        <p id={`${id}-title`} className="lg-setswitch-title">
          {title}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-desc`}
          aria-busy={pending || undefined}
          className="lg-toggle"
          onClick={() => void flip()}
        >
          <span className="lg-toggle-word">{pending ? "Saving..." : on ? "On" : "Off"}</span>
          <span className="lg-toggle-track" aria-hidden="true">
            <span className="lg-toggle-knob" />
          </span>
        </button>
      </div>
      <div id={`${id}-desc`} className="lg-setswitch-desc">
        {description}
      </div>
      <p id={`${id}-status`} className={quiet && !status?.error ? "lg-sr" : "lg-setswitch-status"} role="status" data-error={status?.error || undefined}>
        {status?.text}
      </p>
      {on && tourHref && !pending && (
        <p className="lg-setswitch-tour">
          <Link href={tourHref} className="lg-link">
            {tourLabel}
          </Link>
          <span className="lg-muted"> · a few short cards on what AI does here</span>
        </p>
      )}
    </div>
  );
}
