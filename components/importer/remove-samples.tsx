"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ledger/providers";
import { ErrorLine } from "@/components/ledger/shared";
import { plural } from "@/lib/format";
import type { ActionResult } from "@/lib/validation";

// "Remove the sample companies": archives what is left of the sample sheet (the import's
// removeSampleCompanies action), then says how many went and where they are now. Shown on the
// import's result screen and on the queue while samples are on the board.
export function RemoveSamples({
  workspaceId,
  remove,
  count,
  label,
  className = "lg-btn lg-btn-sm",
}: {
  workspaceId: string;
  remove: (workspaceId: string) => Promise<ActionResult<{ archived: number; kept: number }>>;
  // How many are left, for the question asked first.
  count: number;
  // The button's words, when the line beside it already says what goes.
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const confirm = useConfirm();
  const ask = async () => {
    const what = plural(count, "sample company", "sample companies");
    if (await confirm({ message: `Remove ${what}? ${count === 1 ? "It leaves the board and queue for everyone and goes" : "They leave the board and queue for everyone and go"} to the board's Archived list. Your own companies stay.`, confirmLabel: "Remove", danger: true })) run();
  };
  const run = () =>
    start(async () => {
      setError(null);
      let result: ActionResult<{ archived: number; kept: number }>;
      try {
        result = await remove(workspaceId);
      } catch {
        setError("Couldn't remove them just now. Try again.");
        return;
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const { archived, kept } = result.data;
      setSaid(
        archived === 0
          ? "No sample companies left to remove."
          : `Removed ${plural(archived, "sample company", "sample companies")}. They are in the board's Archived list if you want one back.${kept > 0 ? ` ${plural(kept, "is", "are")} claimed by someone else and stayed.` : ""}`,
      );
      router.refresh();
    });

  if (said) {
    return (
      <p className="lg-hint" role="status">
        {said}
      </p>
    );
  }
  return (
    <div className="lg-removesamples">
      <button type="button" className={className} disabled={pending} onClick={ask}>
        {pending ? "Removing..." : label ? label : count === 1 ? "Remove the sample company" : `Remove the ${count} sample companies`}
      </button>
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}
