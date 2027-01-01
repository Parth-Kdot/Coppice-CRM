"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useInDemo } from "@/components/ledger/demo-note";
import { Disclosure } from "@/components/ledger/disclosure";
import { FactChip } from "@/components/ledger/lab/explain-panel";
import type { WeeklyBriefView } from "@/lib/weekly-brief";
import { BRIEF_COOKIE } from "@/lib/weekly-brief/week";
import { gluedPieces } from "./weekly-brief-glue";
import "./weekly-brief.css";

// The Monday brief at the top of the queue home. The page renders it at once from what is stored
// (or the code-written lines when nothing is yet). Only when this week's brief is missing does the
// browser ask the route to write it, once, after the page is on screen, so Claim and Log outreach
// never wait behind the AI. It never polls: a brief someone else is writing shows on the next visit.
// Every number in the narrated text is a chip drawn from the stored facts, as on the stats page.

// Whether it starts open is decided on the server (the page, with briefOpen in lib/weekly-brief/week.ts),
// so it never opens or closes after the page is drawn and nothing below it jumps. Opening or closing
// it is remembered in a cookie the page reads next time.
type Props = { workspaceId: string; initial: WeeklyBriefView; defaultOpen: boolean };
type Asked = "no" | "done" | "failed";

export function WeeklyBrief({ workspaceId, initial, defaultOpen }: Props) {
  const demo = useInDemo();
  const [view, setView] = useState(initial);
  // The state last remembered; a toggle event for the state it already has (a browser fires one for
  // a <details> drawn open) is not a choice.
  const remembered = useRef(defaultOpen);
  const remember = (open: boolean) => {
    if (open === remembered.current) return;
    remembered.current = open;
    document.cookie = `${BRIEF_COOKIE}=${open ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
  };
  const [asked, setAsked] = useState<Asked>("no");
  const started = useRef(false);
  // The chip the person last pressed, spelled out under the text.
  const [open, setOpen] = useState<{ p: number; i: number } | null>(null);

  useEffect(() => {
    if (initial.state !== "missing" || started.current) return;
    started.current = true;
    fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/weekly-brief`, {
      method: "POST",
      redirect: "manual",
      credentials: "same-origin",
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        const body = response.ok ? ((await response.json()) as { brief: WeeklyBriefView | null }) : null;
        if (body?.brief) {
          setView(body.brief);
          setAsked("done");
        } else setAsked("failed");
      })
      .catch(() => setAsked("failed"));
  }, [initial.state, workspaceId]);

  const narrated = view.paragraphs.length > 0;
  const writing = (view.state === "missing" && asked === "no") || view.state === "writing";
  const shownFact = open ? view.paragraphs[open.p]?.[open.i] : null;
  const lines = (
    <ul className="lg-wbrief-lines">
      {view.lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );

  return (
    <Disclosure summary="Monday brief" count={view.weekLabel} defaultOpen={defaultOpen} onToggle={remember} id="monday-brief" className="lg-wbrief">
      <div className="lg-wbrief-body" aria-busy={writing || undefined}>
        {narrated ? (
          <>
            <div className="lg-explain-text lg-wbrief-text" aria-label="This week in plain words">
              {view.paragraphs.map((paragraph, p) => (
                <p key={p}>
                  {gluedPieces(paragraph).map((piece, k) =>
                    piece.kind === "words" ? (
                      <span key={k}>{piece.text}</span>
                    ) : (
                      <span key={k} className="lg-wbrief-glue">
                        {piece.before}
                        <FactChip
                          segment={piece.chip}
                          pressed={open?.p === p && open.i === piece.index}
                          onPress={() => setOpen(open?.p === p && open.i === piece.index ? null : { p, i: piece.index })}
                        />
                        {piece.after}
                      </span>
                    ),
                  )}
                </p>
              ))}
            </div>
            {shownFact?.kind === "fact" && (
              <p className="lg-hint lg-wbrief-what" role="status">
                <strong>{shownFact.text}</strong> is {shownFact.what}.
              </p>
            )}
            <div className="lg-wbrief-foot">
              <p className="lg-hint lg-wbrief-meta">
                {view.writtenAt && <>{demo ? "Sample text, written" : "Written by AI"} {view.writtenAt}. </>}
                The numbers come straight from your log.
                {view.dropped > 0 && <> {view.dropped === 1 ? "1 sentence was left out by the checks." : `${view.dropped} sentences were left out by the checks.`}</>}
              </p>
              <Disclosure summary="The numbers" variant="inline" className="lg-wbrief-numbers">
                {lines}
              </Disclosure>
            </div>
          </>
        ) : (
          <>
            {lines}
            <p className="lg-hint lg-wbrief-meta" role="status">
              {writing
                ? "Coppice is writing this week's brief. The numbers are here meanwhile."
                : asked === "failed"
                  ? "The brief couldn't be written just now. These numbers come straight from your log."
                  : "These numbers come straight from your log."}
            </p>
          </>
        )}

        {view.mine.count > 0 && (
          <p className="lg-wbrief-mine">
            <span className="lg-wbrief-mine-lead">{view.mine.count === 1 ? "Your claim that ends this week:" : "Your claims that end this week:"}</span>{" "}
            {view.mine.rows.map((claim, i) => (
              <span key={claim.id}>
                {i > 0 && ", "}
                <Link href={`/${workspaceId}/companies/${claim.id}`} className="lg-link">
                  {claim.name}
                </Link>{" "}
                <span className="lg-muted">({claim.until})</span>
              </span>
            ))}
            {view.mine.count > view.mine.rows.length && <span>, and {view.mine.count - view.mine.rows.length} more</span>}.
          </p>
        )}
      </div>
    </Disclosure>
  );
}
