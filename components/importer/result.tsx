"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { decodeCsvBytes } from "@/lib/csv-file";
import { addDays, formatYmd, type Dates } from "@/lib/dates";
import { formatCount, plural } from "@/lib/format";
import { Disclosure } from "@/components/ledger/disclosure";
import { Tick } from "@/components/ledger/marks";
import { celebrate } from "@/components/ledger/motion-kit";
import { ShowMore } from "@/components/ledger/show-more";
import { ErrorLine } from "@/components/ledger/shared";
import { useDates } from "@/components/ledger/time-zone";
import type { ImportResult } from "@/lib/csv";
import type { ActionResult } from "@/lib/validation";
import { RemoveSamples } from "./remove-samples";
import type { Stage } from "@/generated/prisma/enums";

// The importer's result (components/importer/importer.tsx): three tallies, the names behind them
// (folded), the rows that couldn't be imported with why and a download of just those rows, and
// where to go next. The tally takes focus, so it is read out and the keyboard starts from there.
// Finishing an import is a moment: the tally gets the motion kit's celebrate, and the seal in the
// line above it settles down onto the page.

type Named = { row: number; name: string };
type Failed = Named & { reason: string };
// stages: how many imported rows landed in each stage, when the preview's count still matches
// what went in; followUpDays: when the already-emailed ones come back to the queue.
// skippedAsDuplicates: every skipped row was a possible duplicate (the summary bar said so too);
// sample: the sample sheet went in, so the screen offers to remove it again.
export type Done = {
  data: ImportResult;
  imported: Named[];
  skipped: Named[];
  failed: Failed[];
  file: File;
  stages?: Partial<Record<Stage, number>>;
  followUpDays?: number;
  skippedAsDuplicates?: boolean;
  sample?: boolean;
};

const shownName = (n: Named, repeated: ReadonlySet<string>) => (repeated.has(n.name.trim().toLowerCase()) ? `${n.name} (row ${n.row})` : n.name || `Row ${n.row}`);

// The names behind a tally. A name that appears more than once in the file gets its row number, so
// "Brightwater Media" imported and "Brightwater Media" skipped don't read as a contradiction.
// The count is the tally above, so the fold only offers the names.
function NameList({ title, names, repeated }: { title: string; names: Named[]; repeated: ReadonlySet<string> }) {
  if (names.length === 0) return null;
  return (
    <Disclosure variant="inline" summary={`See which were ${title.toLowerCase()}`}>
      <ShowMore initial={20} label="names" as="ul" listClassName="lg-resultlist">
        {names.map((n) => (
          <li key={n.row} className="lg-wrap-any">
            {shownName(n, repeated)}
          </li>
        ))}
      </ShowMore>
    </Disclosure>
  );
}

// Just the rows that couldn't be imported, as a CSV with the file's own header, to fix and import
// again. Built in the browser from the file still held here; nothing is sent anywhere.
async function failedRowsCsv(file: File, rows: number[]): Promise<string> {
  const { default: Papa } = await import("papaparse");
  const { text } = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()));
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: false });
  // Blank rows above the header are skipped, like lib/csv.ts parseCsv; row numbers still count them.
  const headerIndex = Math.max(0, parsed.data.findIndex((cells) => cells.some((c) => c.trim() !== "")));
  const header = parsed.data[headerIndex] ?? [];
  const records = parsed.data.slice(headerIndex + 1);
  const wanted = new Set(rows);
  const picked = records.filter((_, i) => wanted.has(headerIndex + i + 2));
  return `﻿${Papa.unparse([header, ...picked])}`;
}

function FailedList({ failed, file }: { failed: Failed[]; file: File }) {
  const [error, setError] = useState<string | null>(null);
  if (failed.length === 0) return null;
  const download = async () => {
    setError(null);
    try {
      const csv = await failedRowsCsv(file, failed.map((f) => f.row));
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${file.name.replace(/\.csv$/i, "")}-to-fix.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Couldn't build the file. Fix the rows listed here in the sheet instead.");
    }
  };
  return (
    <Disclosure variant="inline" summary="Couldn't import" count={failed.length}>
      <ShowMore initial={20} label="rows" as="ul" listClassName="lg-resultlist lg-resultfail">
        {failed.map((f) => (
          <li key={f.row} className="lg-wrap-any">
            Row {f.row}
            {f.name ? ` (${f.name})` : ""}: {f.reason}
          </li>
        ))}
      </ShowMore>
      <p className="mt-2">
        <button type="button" className="lg-linkbtn" onClick={download}>
          Download these rows as CSV
        </button>
      </p>
      <ErrorLine>{error}</ErrorLine>
    </Disclosure>
  );
}

const dayAfter = (days: number, { dayString }: Dates) => formatYmd(addDays(dayString(new Date()), days), { weekday: "long", month: "long", day: "numeric" });

// What the import did, in the words of the queue: who comes back when, what's fresh to claim,
// and what's already settled. Only the parts that happened, joined into one sentence.
function whatHappened(stages: Partial<Record<Stage, number>>, followUpDays: number | undefined, dates: Dates): string | null {
  const n = (s: Stage) => stages[s] ?? 0;
  const open = n("CONTACTED") + n("REPLIED") + n("IN_CONVERSATION");
  const parts: string[] = [];
  if (open > 0) {
    const when = followUpDays && followUpDays > 0 ? `come back to your queue on ${dayAfter(followUpDays, dates)}` : "are in your queue";
    parts.push(`${formatCount(open)} you already emailed ${when}`);
  }
  if (n("NOT_CONTACTED") > 0) parts.push(`${plural(n("NOT_CONTACTED"), "fresh lead is", "fresh leads are")} ready to claim`);
  if (n("COMMITTED") > 0) parts.push(`${plural(n("COMMITTED"), "sponsor is", "sponsors are")} marked Committed`);
  if (n("DECLINED") > 0) parts.push(`${formatCount(n("DECLINED"))} that declined stay on file`);
  if (parts.length === 0) return null;
  if (parts.length === 1) return `${parts[0].charAt(0).toUpperCase()}${parts[0].slice(1)}.`;
  const last = parts.pop();
  return `${parts.join(", ")} and ${last}.`;
}

export function ImportDone({
  workspaceId,
  result,
  again,
  removeSamples,
}: {
  workspaceId: string;
  result: Done;
  again: () => void;
  removeSamples?: (workspaceId: string) => Promise<ActionResult<{ archived: number; kept: number }>>;
}) {
  const dates = useDates();
  const tallyRef = useRef<HTMLDListElement>(null);
  const sealRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    tallyRef.current?.focus({ preventScroll: true });
    // Only a file that added something is worth a celebration.
    if (result.data.imported > 0) void celebrate(tallyRef.current, { mark: sealRef.current });
  }, [result]);

  const count = new Map<string, number>();
  for (const n of [...result.imported, ...result.skipped]) {
    const key = n.name.trim().toLowerCase();
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const repeated = new Set([...count].filter(([, n]) => n > 1).map(([key]) => key));

  const added = result.data.imported;
  const summary = result.stages ? whatHappened(result.stages, result.followUpDays, dates) : null;
  // Zero tiles say nothing, so only the counts that happened are shown; Imported always is.
  const tiles = [
    { key: "imported", label: "Imported", value: result.data.imported, tone: "ok" as const, always: true },
    { key: "skipped", label: result.skippedAsDuplicates ? "Skipped as duplicates" : "Skipped", value: result.data.skipped, tone: undefined, always: false },
    { key: "failed", label: "Couldn’t import", value: result.data.errored, tone: "bad" as const, always: false },
  ].filter((t) => t.always || t.value > 0);
  return (
    <div className="lg-importdone">
      <p className="lg-importdone-head">
        <span className="lg-importdone-seal" ref={sealRef} data-none={added === 0 || undefined}>
          <Tick size={22} auto={false} className="lg-tick-draw" />
        </span>
        <span className="lg-importdone-words">
          <span className="lg-tag">Import finished</span>
          <span className="lg-importdone-line">{added === 0 ? "Nothing new on the board" : `${formatCount(added)} ${added === 1 ? "company is" : "companies are"} in`}</span>
        </span>
      </p>
      {summary && <p className="lg-importdone-what">{summary}</p>}
      <dl className="lg-tally" role="status" tabIndex={-1} ref={tallyRef} data-count={tiles.length}>
        {tiles.map((t) => (
          <div key={t.key}>
            <dt className="lg-tag">{t.label}</dt>
            <dd data-tone={t.value > 0 ? t.tone : undefined}>{formatCount(t.value)}</dd>
          </div>
        ))}
      </dl>
      {result.sample && added > 0 && removeSamples && <SampleNote workspaceId={workspaceId} remove={removeSamples} />}
      <div className="lg-resultlists">
        <NameList title="Imported" names={result.imported} repeated={repeated} />
        <NameList title="Skipped" names={result.skipped} repeated={repeated} />
        <FailedList failed={result.failed} file={result.file} />
      </div>
      <div className="lg-resultnext">
        <Link href={`/${workspaceId}`} className="lg-btn lg-btn-primary">
          Go to the queue
        </Link>
        {added > 0 ? (
          // New companies start in Not contacted (unless Smart import read a stage): the board opens with that column showing all of them.
          <Link href={`/${workspaceId}/board?all=NOT_CONTACTED`} className="lg-link">
            Open the board
          </Link>
        ) : (
          <Link href={`/${workspaceId}/board`} className="lg-link">
            See the board
          </Link>
        )}
        <button type="button" onClick={again} className="lg-linkbtn">
          Import another file
        </button>
      </div>
    </div>
  );
}

// After the sample sheet: say plainly these are made up, and offer to take them off again.
function SampleNote({ workspaceId, remove }: { workspaceId: string; remove: (workspaceId: string) => Promise<ActionResult<{ archived: number; kept: number }>> }) {
  return (
    <div className="lg-importdone-sample">
      <p>
        These are <strong>sample companies</strong>, made up so you can see how Coppice works. Each one&apos;s notes say so. Claim one, log an email, try the board.
      </p>
      <RemoveSamples workspaceId={workspaceId} remove={remove} />
    </div>
  );
}
