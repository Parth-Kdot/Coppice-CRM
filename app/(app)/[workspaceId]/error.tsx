"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef } from "react";

// Something broke while a workspace screen was drawn. This boundary sits inside the workspace
// layout, so the spine, search and tab bar stay on screen and the person can move to another page
// instead of losing the whole frame. The digest is the id Next.js logs with the real error.
export default function WorkspaceError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const params = useParams<{ workspaceId: string }>();
  const base = `/${encodeURIComponent(params.workspaceId ?? "")}`;
  const digest = error instanceof Error ? error.digest : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="max-w-[640px] py-6">
      <title>Something went wrong</title>
      <h1 ref={heading} tabIndex={-1} className="lg-h1 outline-none">
        Something went wrong
      </h1>
      <p className="lg-sub mt-2">This page didn&apos;t load. Nothing you saved is lost. Try it again, or go back to the queue.</p>
      {digest && <p className="lg-sub mt-2">If it keeps happening, send the owner this code: {digest}</p>}
      <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" onClick={() => retry()} className="lg-btn lg-btn-primary">
          Try again
        </button>
        <Link href={base} className="lg-link">
          Back to the queue
        </Link>
      </p>
    </div>
  );
}
