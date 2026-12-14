"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useConfirm } from "./providers";
import { ErrorLine } from "./shared";
import type { ActionResult } from "@/lib/validation";

// "Turn assistants on" in Connect your agents, for an owner while assistants are off: it says what
// that means first, in the page's own dialog, then switches them on with the same server action as
// the AI assistants section's switch (owners only, refused in a demo copy), and the page redraws
// with the steps ready to use.
export function EnableAssistants({ workspaceId, workspaceName, action }: { workspaceId: string; workspaceName: string; action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult> }) {
  const confirm = useConfirm();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const turnOn = async () => {
    if (pending) return;
    const ok = await confirm({
      message: `Turn assistants on? Everyone in ${workspaceName} can then connect one, and each can do only what its person can. You can turn this off any time.`,
      confirmLabel: "Turn assistants on",
    });
    if (!ok) return;
    setError(null);
    const form = new FormData();
    form.set("workspaceId", workspaceId);
    form.set("enabled", "on");
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await action(null, form);
      } catch {
        result = { ok: false, error: "Couldn't turn them on just now. Try again." };
      }
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  };
  return (
    <div className="lg-agents-enable">
      <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" onClick={turnOn} aria-busy={pending || undefined}>
        {pending ? "Turning on..." : "Turn assistants on"}
      </button>
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
