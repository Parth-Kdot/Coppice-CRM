"use client";

import { useEffect, useRef, useState } from "react";
import { Disclosure } from "@/components/ledger/disclosure";
import { WarningIcon } from "@/components/ledger/icons";
import { LedgerMenu } from "@/components/ledger/ledger-menu";
import type { ImportPreview } from "@/lib/csv";
import type { SmartStart } from "@/lib/smart-import";
import { SMART_CHUNK_ROWS, SMART_MAX_ROWS } from "@/lib/limits";
import { readingMatches, type SmartActions, type SmartState } from "./use-smart-import";
import "@/components/ledger/smart-import.css";
import { Meter } from "@/components/ledger/meter";

// Step 2 of the importer with Smart import on: the switch, the columns to read, the sheet's board
// year, and how far the reading has got. Whatever goes wrong (the column suggestion, starting the
// reading, or a chunk of it) is said in one place with one Try again, which repeats the call that
// failed, and one "Continue without AI", which turns Smart import off and keeps the normal import.

function FreeTextColumns({ smart, view }: { smart: SmartState; view: ImportPreview }) {
  return (
    <fieldset className="lg-smart-cols">
      <legend className="lg-label">Columns to read</legend>
      {view.headers.map((header, index) => {
        // The server refuses these too (lib/smart-import/start.ts).
        const taken = index === view.mapping.name || index === view.mapping.contactEmail || index === view.mapping.website;
        return (
          <label key={index} className="lg-smart-col" data-off={taken || undefined}>
            <input
              type="checkbox"
              className="lg-check"
              disabled={taken || smart.busy}
              checked={smart.freeText.includes(index)}
              onChange={(e) => {
                smart.discardReading();
                smart.setFreeText(e.target.checked ? [...smart.freeText, index].sort((a, b) => a - b) : smart.freeText.filter((c) => c !== index));
              }}
            />
            <span>{header.trim() || `Column ${index + 1}`}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

function BoardYear({ smart, actions }: { smart: SmartState; actions: SmartActions }) {
  const { options } = actions;
  return (
    <div className="lg-smart-year" id="smart-year">
      <p className="lg-maplabel" aria-hidden="true">
        The sheet is from
      </p>
      <LedgerMenu
        hideLabel
        label="The board year the sheet is from"
        value={String(smart.cycle)}
        options={options.cycles.map((c) => ({ value: String(c.start), label: c.start === options.current ? `${c.label} (this year)` : c.label }))}
        onChange={(value) => {
          smart.discardReading();
          smart.setCycle(Number(value));
        }}
      />
      {smart.cycle < options.current && (
        <p className="lg-hint">An earlier year&apos;s sheet comes back as fresh leads: Not contacted, with what the sheet said added to the notes.</p>
      )}
    </div>
  );
}

type Failure = { text: string; retry: () => void; wait: boolean };

// The one failure box: what went wrong, Try again, and Continue without AI.
function SmartFailure({ failure, busy, giveUp }: { failure: Failure; busy: boolean; giveUp: () => void }) {
  return (
    <div className="lg-smart-fail" role="alert">
      <p className="lg-smart-fail-text">
        <WarningIcon size={16} />
        <span>{failure.text}</span>
      </p>
      <div className="lg-smart-fail-acts">
        <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" disabled={busy} onClick={failure.retry}>
          Try again
        </button>
        <button type="button" className="lg-btn lg-btn-sm" disabled={busy} onClick={giveUp}>
          Continue without AI
        </button>
      </div>
      {failure.wait && !busy && <AutoContinue onGo={failure.retry} />}
    </div>
  );
}

export function SmartColumns({ smart, actions, view, pending }: { smart: SmartState; actions: SmartActions; view: ImportPreview; pending: boolean }) {
  const { options } = actions;
  const stale = smart.session !== null && !readingMatches(smart, view.mapping);
  const done = smart.session !== null && smart.next >= smart.session.chunkCount;
  const session = smart.session;
  // At most one failure is shown: a chunk of the reading, then starting it or the suggestion, then a
  // suggestion that came back with a note worth retrying.
  const failure: Failure | null =
    smart.readError && session && !stale
      ? { text: smart.readError.error, retry: () => void smart.readFrom(session, smart.next), wait: smart.readError.rateLimited }
      : smart.error
        ? { text: smart.error, retry: () => void (smart.errorStep === "suggest" ? smart.turn(true, view) : smart.startReading(view.mapping)), wait: false }
        : smart.note && smart.noteRetryable
          ? { text: smart.note, retry: () => void smart.turn(true, view), wait: false }
          : null;
  return (
    <section className="lg-smart" aria-labelledby="smart-h">
      <h3 id="smart-h" className="lg-h3">
        Smart import
      </h3>
      <label className="lg-switch">
        <input type="checkbox" className="lg-check" checked={smart.on} disabled={smart.busy || pending} onChange={(e) => smart.turn(e.target.checked, view)} />
        <span>Read the free-text columns with AI</span>
      </label>
      <p className="lg-hint lg-smart-say">
        Coppice reads notes like &ldquo;emailed 3/2 by Sam, said reach out in Aug&rdquo; and proposes a stage, dates and a contact, each with the text it came from.
        You use, change or leave out each one. Up to {SMART_MAX_ROWS} rows with free text are read per import; the rest import the normal way.
      </p>
      <p className="lg-hint lg-smart-cost">
        Ticking this sends the headers, company names and industries to Google&apos;s Gemini to suggest the columns, and uses 1 AI credit. Your notes are only sent when you press Read
        the free-text cells: 1 credit for every {SMART_CHUNK_ROWS} rows, and 1 to look for duplicates.
      </p>
      {options.groq && (
        <Disclosure variant="inline" summary="What is sent to AI?">
          <p className="lg-hint">
            To suggest the columns, Google&apos;s Gemini gets the headers only when they are plain spreadsheet words (otherwise their shape, like
            &ldquo;2 words&rdquo;), the company names and industries from columns plainly labeled as such (like &ldquo;Company&rdquo; or
            &ldquo;Industry&rdquo;), and for up to 15 sample rows only the shape of the other cells (like &ldquo;6 words, has a date&rdquo;), not their
            words. To spot possible duplicates, Gemini also gets the sheet&apos;s company names and the names of the companies already saved in this workspace, archived ones
            included, each cut before any note (&ldquo;Acme (ask Dana)&rdquo; is sent as &ldquo;Acme&rdquo;) or left out if it is only a note; with more than 600
            names in all, that check is skipped. The free-text cells, which can include names, go to Groq, with email addresses and phone numbers in US or
            international (+) format masked.
          </p>
        </Disclosure>
      )}
      {smart.on && !options.groq && (
        <p className="lg-error" role="status">
          <WarningIcon size={16} />
          <span>Smart import isn&apos;t available right now. The normal import below still works.</span>
        </p>
      )}
      {smart.on && options.groq && (
        <div className="lg-smart-body">
          {smart.mappingNote && (
            <div className="lg-smart-mapnote" role="status">
              <p>
                {smart.mappingNote.changes.join(". ")}.
                {smart.mappingNote.why && ` ${smart.mappingNote.why}`}
              </p>
              <button type="button" className="lg-btn lg-btn-sm" disabled={smart.busy || pending} onClick={() => smart.undoMapping(view.mapping)}>
                Undo
              </button>
            </div>
          )}
          {smart.note && !(smart.noteRetryable && failure) && (
            <div className="lg-smart-mapnote" role="status">
              <p>{smart.note}</p>
            </div>
          )}
          <FreeTextColumns smart={smart} view={view} />
          <BoardYear smart={smart} actions={actions} />
          {failure && <SmartFailure failure={failure} busy={smart.busy || pending} giveUp={() => smart.turn(false, view)} />}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* After a failed chunk, Try again above goes on from it: no second button that starts over. */}
            {!(smart.readError && !stale) && (
              <button
                type="button"
                className="lg-btn lg-btn-primary"
                disabled={smart.busy || pending || smart.freeText.length === 0}
                onClick={() => smart.startReading(view.mapping)}
              >
                {smart.session && !stale ? "Read again" : "Read the free-text cells"}
              </button>
            )}
            {smart.busy && (
              <span className="lg-hint" role="status">
                Working...
              </span>
            )}
          </div>
          {stale && <p className="lg-hint mt-2">The columns changed since the cells were read. Read them again to use Smart import.</p>}
          {smart.session && !stale && <SmartProgress smart={smart} done={done} />}
        </div>
      )}
    </section>
  );
}

// After Groq's per-minute limit, the reading goes on by itself once the minute is up. The seconds
// are shown, not announced; the error line above already said what is happening.
const WAIT_SECONDS = 60;
function AutoContinue({ onGo }: { onGo: () => void }) {
  const [left, setLeft] = useState(WAIT_SECONDS);
  const go = useRef(onGo);
  useEffect(() => {
    go.current = onGo;
  });
  useEffect(() => {
    if (left <= 0) {
      go.current();
      return;
    }
    const timer = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  return (
    <p className="lg-hint mt-1">
      Going on by itself in <span aria-hidden="true">{left} s</span>
      <span className="sr-only">a minute</span>.
    </p>
  );
}

function SmartProgress({ smart, done }: { smart: SmartState; done: boolean }) {
  const session = smart.session as SmartStart;
  const read = Math.min(session.rowsToRead, smart.next * session.chunkRows);
  return (
    <div className="lg-usage">
      <p className="lg-usage-line" role="status">
        {session.rowsToRead === 0
          ? "No row has free text in those columns."
          : done
            ? `Read all ${session.rowsToRead} rows with free text.`
            : `Read ${read} of ${session.rowsToRead} rows with free text.`}
        {session.overCap > 0 && ` ${session.overCap} more ${session.overCap === 1 ? "row is" : "rows are"} past the ${SMART_MAX_ROWS}-row limit and will import the normal way.`}
      </p>
      {session.rowsToRead > 0 && (
        <Meter value={done ? session.rowsToRead : read} max={session.rowsToRead} />
      )}
      {session.lookalikeNote && <p className="lg-hint mt-1">{session.lookalikeNote}</p>}
    </div>
  );
}
