"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { readKeptNote } from "@/components/ledger/kept-note";
import { openedWorkspace } from "@/components/ledger/opened-workspace";

// On the site's 404 page. It reads the same for an address that never existed and for a workspace this
// account can't open, so ids can't be probed. But someone who had the workspace open in this very tab
// a moment ago already knows it exists: tell them what happened, and hand back a note they were typing
// on a company page when their access ended.
const subscribe = () => () => undefined;

export function LostAccess({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [, workspaceId, section, companyId] = pathname.split("/");
  const was = useSyncExternalStore(
    subscribe,
    () => Boolean(workspaceId) && openedWorkspace() === workspaceId,
    () => false,
  );
  if (!was) return <>{children}</>;
  return (
    <>
      <p className="max-w-[46ch] text-[1.0625rem] text-ink-2" role="alert">
        You no longer have access to this workspace. An owner may have removed you, or the workspace was deleted.
      </p>
      {section === "companies" && companyId && <UnloggedNote companyId={companyId} />}
    </>
  );
}

// A note typed on a company page that can't be opened any more, to copy out. Nothing when there is none.
export function UnloggedNote({ companyId }: { companyId: string }) {
  const note = useSyncExternalStore(
    subscribe,
    () => readKeptNote(companyId),
    () => "",
  );
  if (!note) return null;
  return (
    <label className="block w-full max-w-[46ch] text-ink-2">
      Your note wasn&apos;t logged. Copy it from here:
      <textarea readOnly rows={4} value={note} className="mt-1 block w-full border border-rule bg-sheet p-2.5 text-ink" />
    </label>
  );
}
