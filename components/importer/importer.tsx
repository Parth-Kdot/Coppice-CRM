"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition, type DragEvent } from "react";
import { fileProblem } from "@/lib/csv-file";
import { SAMPLE_COUNT, SAMPLE_CSV, SAMPLE_FILE_NAME } from "@/lib/import-sample";
import { DuplicateGroups, groupHeadingId } from "@/components/importer/duplicates";
import { ImportDone, type Done } from "@/components/importer/result";
import { SampleRows } from "@/components/importer/sample";
import { CLOSED_CONFIRM_ID, closedCheckLabel, ExtraColumns, followUpDays, STATUS_COLUMN_ID, UNREAD_STATUS } from "@/components/importer/extra-columns";
import { HEADER_ROW_ID, HeaderRow } from "@/components/importer/header-row";
import { PASTED_FILE_NAME, PasteBox } from "@/components/importer/paste-box";
import { ColumnsGrid, ColumnsLine, Entry, MalformedRows, RowProblems, RowWarnings, swapColumn, UnusedColumns } from "@/components/importer/steps";
import { ImportSummary, type ImportCheck } from "@/components/importer/summary";
import { formatCount } from "@/lib/format";
import { SmartColumns } from "@/components/importer/smart/columns";
import { SmartReview } from "@/components/importer/smart/review";
import { readingMatches, useSmartImport, type SmartActions } from "@/components/importer/smart/use-smart-import";
import { Disclosure } from "@/components/ledger/disclosure";
import { useEarlyFile } from "@/components/ledger/early-file";
import { focusSoon } from "@/components/ledger/focus";
import { ImportIcon, WarningIcon } from "@/components/ledger/icons";
import { prefersReducedMotion } from "@/components/ledger/motion-kit";
import { useNotify } from "@/components/ledger/providers";
import { ErrorLine } from "@/components/ledger/shared";
import type { ImportPreview, ImportResult } from "@/lib/csv";
import { CONTAINED_WHY, carryDecisions, generations, mergeGroups, previewSources, stagesComingIn, type ReviewGroup, type ReviewSource } from "@/lib/import-review";
import type { Quote } from "@/lib/smart-import";
import type { ActionResult, ImportField, ImportMapping } from "@/lib/validation";
import "@/components/ledger/company.css";
import "@/components/ledger/pages.css";
import "@/components/ledger/import.css";

type Props = {
  workspaceId: string;
  // A demo copy: only the sample sheet can be imported (the actions refuse any other file).
  demo?: boolean;
  // Opened from "Try it with sample companies" (?sample=1): the sample sheet is loaded at once.
  startWithSample?: boolean;
  preview: (prev: ActionResult<ImportPreview> | null, form: FormData) => Promise<ActionResult<ImportPreview>>;
  run: (prev: ActionResult<ImportResult> | null, form: FormData) => Promise<ActionResult<ImportResult>>;
  // Smart import, offered only while AI is on for the workspace.
  smart?: SmartActions;
  // "Remove the sample companies" on the result screen, after the sample sheet was imported.
  removeSamples?: (workspaceId: string) => Promise<ActionResult<{ archived: number; kept: number }>>;
};

// A problem the server reported (a refusal) reads as is; one it couldn't answer (the network, a
// crash) gets a Try again.
type Problem = { text: string; retry: boolean };
const UNREACHABLE = "Coppice couldn't check the file just now. Try again.";

// The CSV import screen: drop or choose a file, check the columns, review problems and look-alikes,
// import. Every step sends the file to the server, which parses and checks it again (lib/csv.ts);
// this component only shows what the server sends back and remembers the person's choices.
//
// Each chosen file gets a generation number. A preview, a Smart import suggestion or a reading
// chunk that comes back for an older file is dropped, so the page never mixes two files.
export function CsvImporter({ workspaceId, preview, run, smart, demo = false, startWithSample = false, removeSamples }: Props) {
  const notify = useNotify();
  const [file, setFile] = useState<File | null>(null);
  const [view, setView] = useState<ImportPreview | null>(null);
  // Rows the person chose to skip, starting from the suggested ones.
  const [skips, setSkips] = useState<Set<number>>(new Set());
  // Duplicate groups the person confirmed. Only for the screen: the server gets the skips.
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  // The Committed and Declined rows the person ticked as right, as closedKey below. Any other set of rows needs a new tick.
  const [closedTicked, setClosedTicked] = useState<string | null>(null);
  // The group shown in the one-at-a-time review.
  const [current, setCurrent] = useState<string | null>(null);
  const [result, setResult] = useState<Done | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<Problem | null>(null);
  const [importError, setImportError] = useState<Problem | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  // A file whose rows are all in Coppice already shows a short "nothing new" answer; this opens the full review anyway.
  const [reviewAnyway, setReviewAnyway] = useState(false);
  // The person went to look at the rows Smart import holds back.
  const [heldSeen, setHeldSeen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const id = useId();
  const inputId = `${id}-file`;
  const errorId = `${id}-import-error`;

  const [gens] = useState(generations);
  const fileNow = useRef<File | null>(null);
  // What the review looked like at the last render, so a new preview can keep its decisions.
  const latest = useRef<{ groups: ReviewGroup[]; skips: Set<number>; confirmed: Set<string> }>({ groups: [], skips: new Set(), confirmed: new Set() });

  // The sample sheet's File, made once: sent with sample=1, so the server reads its own copy.
  const [sampleFile] = useState(() => new File([SAMPLE_CSV], SAMPLE_FILE_NAME, { type: "text/csv" }));
  const send = (chosen: File, fields: Record<string, string>) => {
    const form = new FormData();
    form.set("workspaceId", workspaceId);
    form.set("file", chosen);
    if (chosen === sampleFile) form.set("sample", "1");
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    return form;
  };

  const choose = (row: number, skip: boolean) =>
    setSkips((now) => {
      if (now.has(row) === skip) return now;
      const next = new Set(now);
      if (skip) next.add(row);
      else next.delete(row);
      return next;
    });
  const chooseMany = (effects: { row: number; skip: boolean }[]) =>
    setSkips((now) => {
      const next = new Set(now);
      for (const e of effects) {
        if (e.skip) next.add(e.row);
        else next.delete(e.row);
      }
      return next;
    });

  // Smart import's calls, guarded: a throw becomes a message, and an answer for a file that is no
  // longer chosen is dropped (as an empty refusal, which the panel shows as nothing).
  const guardedSmart = useMemo<SmartActions | undefined>(() => {
    if (!smart) return undefined;
    const guard = gens.guard;
    const refusal = (error: string) => ({ ok: false as const, error });
    return {
      options: smart.options,
      suggest: guard(smart.suggest, refusal(""), refusal(UNREACHABLE)),
      start: guard(smart.start, refusal(""), refusal(UNREACHABLE)),
      read: guard(smart.read, { ...refusal(""), rateLimited: false }, { ...refusal(UNREACHABLE), rateLimited: false, retryable: true as const }),
      run: guard(smart.run, refusal(""), refusal(UNREACHABLE)),
    };
  }, [smart, gens]);

  // Asks the server for a preview, with the guessed columns (mapping null) or the chosen ones. With
  // `carry`, groups that didn't change keep their choices and their Confirm.
  // `headerRow`: the row the person said holds the column names, with the columns guessed again from it.
  const review = (chosen: File, mapping: ImportMapping | null, carry: boolean, headerRow?: number) => {
    const at = gens.current();
    startTransition(async () => {
      setPreviewError(null);
      setImportError(null);
      let res: ActionResult<ImportPreview>;
      try {
        res = await preview(null, send(chosen, mapping ? { mapping: JSON.stringify(mapping) } : headerRow ? { headerRow: String(headerRow) } : {}));
      } catch {
        if (at === gens.current()) setPreviewError({ text: UNREACHABLE, retry: true });
        return;
      }
      if (at !== gens.current()) return;
      if (!res.ok) {
        setPreviewError({ text: res.error, retry: false });
        if (mapping) setGridOpen(true);
        return;
      }
      const data = res.data;
      const extra = readingMatches(smartState, data.mapping) ? lookalikeSources(smartState.session!.lookalikes) : [];
      const groups = mergeGroups(previewSources(data, extra));
      const suggested = [...data.defaultSkips, ...smartState.heldRows(data.mapping)];
      const kept = carry ? carryDecisions(latest.current, { groups, suggested }) : { skips: new Set(suggested), confirmed: new Set<string>(), lost: 0 };
      setView(data);
      setSkips(kept.skips);
      setConfirmed(kept.confirmed);
      if (kept.lost > 0) notify(`${kept.lost} decided ${kept.lost === 1 ? "group" : "groups"} changed and need${kept.lost === 1 ? "s" : ""} another look.`);
      if (!carry) {
        setClosedTicked(null);
        setCurrent(null);
        setGridOpen(data.nameAssumed);
      }
    });
  };

  const smartState = useSmartImport({
    actions: guardedSmart,
    settled: new Set(view?.settled ?? []),
    // Nothing for a file that is no longer chosen, which also stops a reading in progress.
    send: (fields) => (file && file === fileNow.current ? send(file, fields) : null),
    applyMapping: (mapping) => {
      if (file && file === fileNow.current) review(file, mapping, true);
    },
    skips,
    choose,
    release: (rows) => {
      const suggested = new Set(view?.defaultSkips ?? []);
      for (const row of rows) choose(row, suggested.has(row));
    },
  });
  // Smart import is used for the import only if its reading matches the columns shown now.
  const smartReady = Boolean(smart && view && readingMatches(smartState, view.mapping));

  // The duplicate review: exact groups, names inside names, and Smart import's look-alikes, joined
  // so that each row is decided in one group only.
  const smartLookalikes = smartReady ? smartState.session!.lookalikes : null;
  const groups = view ? mergeGroups(previewSources(view, smartLookalikes ? lookalikeSources(smartLookalikes) : [])) : [];
  useLayoutEffect(() => {
    latest.current = { groups, skips, confirmed };
  });
  const doNotContact = new Map<number, Quote>(
    smartReady
      ? [...smartState.session!.doNotContact.map((d) => [d.row, d] as const), ...smartState.proposals.flatMap((p) => (p.doNotContact ? [[p.row, p.doNotContact] as const] : []))]
      : [],
  );
  const details = new Map((view?.details ?? []).map((d) => [d.row, d]));
  const saysDoNotContact = new Set([...doNotContact.keys(), ...(view?.doNotContact ?? []).map((d) => d.row)]);
  const suggested = new Set([...(view?.defaultSkips ?? []), ...[...doNotContact.keys()].filter((row) => smartState.heldBack.has(row))]);
  const open = groups.filter((g) => !confirmed.has(g.key));
  const importing = view ? view.rowCount - view.errors.length - skips.size : 0;
  // Only rows that will be imported are counted by stage, so the tick below promises what happens.
  const coming = view ? stagesComingIn(view, skips) : {};
  const comingAs = (stage: keyof typeof coming) => coming[stage]?.length ?? 0;
  const closedKey = JSON.stringify([coming.COMMITTED ?? [], coming.DECLINED ?? []]);
  const closedConfirmed = closedTicked === closedKey;
  // Rows in groups nobody has decided yet that will be skipped as things stand (the suggestion).
  const undecidedSkips = new Set(open.flatMap((g) => g.rows.map((r) => r.row)).filter((row) => skips.has(row))).size;

  // Picking a file: checked here first (name and size), so a wrong file is refused at once.
  // A refused file leaves whatever is on the page as it was.
  const pick = (chosen: File | null) => {
    if (!chosen) return;
    const problem = fileProblem(chosen);
    if (problem) {
      setPickError(problem);
      return;
    }
    gens.next();
    smartState.reset();
    setResult(null);
    setPreviewError(null);
    setImportError(null);
    setPickError(null);
    fileNow.current = chosen;
    setFile(chosen);
    setView(null);
    setSkips(new Set());
    setConfirmed(new Set());
    setCurrent(null);
    setGridOpen(false);
    setReviewAnyway(false);
    setHeldSeen(false);
    review(chosen, null, false);
  };

  const busy = pending || smartState.busy;
  // Opened from "Try it with sample companies": the sample sheet goes straight into the review.
  const sampleStarted = useRef(false);
  useEffect(() => {
    if (!startWithSample || sampleStarted.current) return;
    sampleStarted.current = true;
    pick(sampleFile);
    // Once, on the first render only; pick is a fresh function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startWithSample, sampleFile]);
  useEarlyFile(inputId);
  const usingSample = file === sampleFile;
  const pasted = file?.name === PASTED_FILE_NAME;
  // The drop zone (and the input in it) gives way to the review, or the review to the drop zone:
  // focus that fell to <body> goes to the file input, so the keyboard carries on from there.
  // Not on the first load, though: the page opens with nothing focused, so "Choose a CSV file"
  // doesn't greet the person with a focus ring before they have done anything.
  const reviewing = Boolean(view);
  const was = useRef({ reviewing, busy });
  useEffect(() => {
    const before = was.current;
    was.current = { reviewing, busy };
    if (before.reviewing === reviewing && before.busy === busy) return;
    if (!busy && (!document.activeElement || document.activeElement === document.body)) document.getElementById(inputId)?.focus({ preventScroll: true });
  }, [reviewing, busy, inputId]);

  // The Committed and Declined confirm box, brought into view and lit once (the summary bar's
  // "below" link, and a press of the held Import button).
  const showConfirm = () => {
    const box = document.getElementById(CLOSED_CONFIRM_ID);
    box?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    box?.focus({ preventScroll: true });
    const label = box?.closest<HTMLElement>(".lg-impconfirm");
    if (label) {
      delete label.dataset.flash;
      void label.offsetWidth;
      label.dataset.flash = "";
    }
  };

  // The first status nobody has said the meaning of, when the import waits for it.
  const showStatus = () => {
    const row = document.querySelector<HTMLElement>(UNREAD_STATUS) ?? document.getElementById(STATUS_COLUMN_ID);
    row?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    row?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };

  // The "Which row has your column names?" list, when the import waits for it.
  const showHeaderRow = () => {
    const box = document.getElementById(HEADER_ROW_ID);
    box?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    box?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };
  const showHeld = (row: number) => {
    setHeldSeen(true);
    const group = groups.find((g) => g.rows.some((r) => r.row === row));
    if (group) return jumpTo(group.key);
    const card = document.getElementById(`smart-row-${row}`);
    card?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    card?.parentElement?.parentElement?.querySelector<HTMLElement>("input:checked")?.focus({ preventScroll: true });
  };

  const jumpTo = (key: string) => {
    if (confirmed.has(key)) setConfirmed((now) => new Set([...now].filter((k) => k !== key)));
    setCurrent(key);
    focusSoon(`#${CSS.escape(groupHeadingId(id, key))}`);
  };

  // The rows skipped for the reasons the page shows, so the summary and the result say the same.
  const inGroup = (row: number) => groups.some((g) => g.rows.some((r) => r.row === row));
  const held = [...smartState.heldBack].filter((row) => smartReady && skips.has(row)).sort((a, b) => a - b);
  const skipsAreDuplicates = skips.size > 0 && [...skips].every((row) => inGroup(row) && !held.includes(row));
  const skipReason = (row: number): string | undefined => {
    if (saysDoNotContact.has(row)) return inGroup(row) ? "possible duplicate that says not to contact them" : "the sheet says not to contact them";
    if (held.includes(row)) return "the sheet says they declined";
    const odd = view?.malformed.find((m) => m.row === row);
    if (odd) return odd.reason;
    return inGroup(row) ? "possible duplicate" : undefined;
  };

  const importNow = (chosen: File, shown: ImportPreview) => {
    const at = gens.current();
    // Said the same way as the summary bar: "1 skipped as duplicates" there is "Skipped as duplicates 1" after.
    startTransition(async () => {
      setImportError(null);
      const fields = { mapping: JSON.stringify({ ...shown.mapping, closedConfirmed, followUpDays: followUpDays(shown.mapping) }), skip: JSON.stringify([...skips]), seen: JSON.stringify(shown.seen) };
      const nameOf = new Map(shown.names.map((n) => [n.row, n.name]));
      const names = {
        imported: shown.names.filter((n) => !skips.has(n.row)),
        skipped: [...skips].sort((a, b) => a - b).map((row) => ({ row, name: nameOf.get(row) ?? `Row ${row}`, reason: skipReason(row) })),
        failed: shown.errors.map((e) => ({ row: e.row, name: e.name, reason: e.messages.join(" ") })),
      };
      let res: ActionResult<ImportResult>;
      try {
        res =
          guardedSmart && smartReady
            ? await guardedSmart.run(null, send(chosen, { ...fields, sessionId: smartState.session!.sessionId, decisions: JSON.stringify(smartState.decisions()) }))
            : await run(null, send(chosen, fields));
      } catch {
        res = { ok: false, error: "Coppice couldn't finish the import just now. Nothing was imported. Try again." };
      }
      if (at !== gens.current()) return;
      if (!res.ok) {
        setImportError({ text: res.error, retry: /review/i.test(res.error) });
        focusSoon(`#${CSS.escape(errorId)}`);
        return;
      }
      // The stages come from the import itself (the rows it wrote), never from the preview, whose
      // counts include the rows skipped as duplicates.
      setResult({
        data: res.data,
        ...names,
        file: chosen,
        stages: res.data.stages,
        followUpDays: followUpDays(shown.mapping),
        skippedAsDuplicates: skipsAreDuplicates,
        headerRow: shown.headerRow,
        notes: shown.warnings.filter((w) => !skips.has(w.row)).map((w) => ({ row: w.row, name: w.name, reason: w.messages.join(" ") })),
        sample: chosen === sampleFile,
      });
      gens.next();
      fileNow.current = null;
      setView(null);
      setFile(null);
      setConfirmed(new Set());
      smartState.reset();
    });
  };

  // The one file input, shared by the drop zone and "Choose another file". Its value is cleared
  // once read, so choosing the same file again (fixed and re-exported) is read again.
  const input = (
    <input
      id={inputId}
      type="file"
      accept=".csv,text/csv"
      className="lg-file"
      autoComplete="off"
      disabled={busy}
      onChange={(e) => {
        const chosen = e.target.files?.[0] ?? null;
        e.target.value = "";
        pick(chosen);
      }}
    />
  );

  if (result) {
    return (
      <div className="lg-importer">
        <ImportDone
          workspaceId={workspaceId}
          result={result}
          removeSamples={removeSamples}
          again={() => {
            setResult(null);
            focusSoon(`#${CSS.escape(inputId)}`);
          }}
        />
      </div>
    );
  }

  if (!file || !view) {
    const onDrop = (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setDragging(false);
      if (busy) return;
      pick(event.dataTransfer.files?.[0] ?? null);
    };
    return (
      <div className="lg-importer">
        <div
          className="lg-dropzone"
          data-dragging={dragging || undefined}
          data-tour="import-drop"
          onDragOver={(event) => {
            event.preventDefault();
            if (!dragging) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <ImportIcon size={28} className="lg-dropzone-icon" />
          <p className="lg-dropzone-text">
            {pending && file ? (
              <span role="status">Reading {fileLabel(file, usingSample)}...</span>
            ) : demo ? (
              <span className="lg-dropwords-demo">Try the import with a sample sheet of {SAMPLE_COUNT} made-up companies.</span>
            ) : (
              <>
                {/* A touch screen has nothing to drop from: only the button shows there (import.css). */}
                <span className="lg-dropwords">Drop a .csv here or </span>
                <span className="lg-filerow">
                  {input}
                  <label htmlFor={inputId} className="lg-btn lg-btn-primary">
                    Choose a CSV file
                  </label>
                </span>
              </>
            )}
          </p>
          {!demo && !(pending && file) && <PasteBox disabled={busy} onUse={(text) => pick(new File([text], PASTED_FILE_NAME, { type: "text/csv" }))} />}
          {!(pending && file) && (
            <div className="lg-dropzone-sample" data-demo={demo || undefined}>
              <button type="button" className={`lg-btn${demo ? " lg-btn-primary" : ""}`} disabled={busy} onClick={() => pick(sampleFile)} data-tour="import-sample">
                Use a sample sheet
              </button>
              <p className="lg-hint">
                {demo
                  ? "You'll check the columns, see what the review catches and import, like with your own file. Importing your own sheet works once you sign in with Google."
                  : `No sheet to hand? Try it with ${SAMPLE_COUNT} made-up companies, marked as samples. You can remove them in one step later.`}
              </p>
            </div>
          )}
          {smart && !(pending && file) && (
            <p className="lg-hint lg-dropzone-hint">Messy notes or a status column? Smart import can read them once you choose a file.</p>
          )}
          <ErrorLine>{pickError ?? previewError?.text}</ErrorLine>
          {previewError?.retry && file && (
            <button type="button" className="lg-btn lg-btn-sm" onClick={() => review(file, null, false)}>
              Try again
            </button>
          )}
        </div>
        <Disclosure variant="inline" summary="How to get a .csv out of Sheets or Excel" className="mt-3">
          <ul className="lg-howto">
            <li>Google Sheets: File, Download, Comma-separated values (.csv).</li>
            <li>Excel: File, Save a Copy (or Save As), CSV UTF-8 (Comma delimited).</li>
            <li>Keep the header row. Up to 2,000 rows and 3 MB.</li>
            <li>Each company gets at most one contact. A Status column can set each company&apos;s stage after you check what each value means.</li>
          </ul>
          <p className="mt-2">
            <a href="/coppice-import-template.csv" download className="lg-link">
              Download a template
            </a>{" "}
            <span className="lg-muted">(Company, Industry, Website, Notes, Contact name, Contact email)</span>
          </p>
        </Disclosure>
      </div>
    );
  }

  // When nothing can be imported, the bar says why instead of offering a button.
  const validRows = view.rowCount - view.errors.length;
  const existingRows = new Set(groups.filter((g) => g.existing.length > 0).flatMap((g) => g.rows.map((r) => r.row)));
  // A total or a repeated header among them is not a company, so it doesn't count as one left out.
  const odd = new Set(view.malformed.map((m) => m.row));
  const already = [...skips].some((row) => existingRows.has(row) && !odd.has(row));
  const allAlready = validRows > 0 && importing <= 0 && already && [...skips].every((row) => existingRows.has(row) || odd.has(row));
  const zeroReason =
    validRows === 0
      ? "Nothing to import: every row has a problem (see below)."
      : allAlready
        ? "Nothing to import: every company in this sheet is already in Coppice."
        : "Nothing to import: every row is set to skip.";

  // Every row that can be imported is already in Coppice (the same file again, say): say so plainly,
  // with the next steps, instead of a full review that has nothing to do.
  if (allAlready && !reviewAnyway) {
    return (
      <div className="lg-importer">
        <section className="lg-impnothing" aria-labelledby={`${id}-nothing`}>
          <h2 id={`${id}-nothing`} className="lg-h3" tabIndex={-1}>
            Every company in this sheet is already in Coppice.
          </h2>
          <p className="lg-hint lg-wrap-any">
            Nothing new to add from <strong>{fileLabel(file, usingSample)}</strong>. Each one matches a company you already have, so importing it again would only make duplicates.
          </p>
          <div className="lg-impnothing-actions">
            <a href={`/${workspaceId}/board`} className="lg-btn lg-btn-primary">
              Open the board
            </a>
            {!demo && (
              <>
                {input}
                <label htmlFor={inputId} className="lg-btn">
                  Choose another file
                </label>
              </>
            )}
            <button type="button" className="lg-linkbtn" onClick={() => setReviewAnyway(true)}>
              Review the rows anyway
            </button>
          </div>
        </section>
      </div>
    );
  }

  const unread = view.statuses.filter((v) => v.stage === null && v.rows.some((row) => !skips.has(row))).length;
  // A status column with too many different values to read (or none at all) can't be imported as one.
  const noStatuses = typeof view.mapping.stage === "number" && view.statuses.length === 0;
  const closed = [comingAs("COMMITTED"), comingAs("DECLINED")] as const;
  // A group where one row says not to contact the company is never decided by the suggestion alone.
  const warnedGroup = open.find((g) => g.rows.some((entry) => saysDoNotContact.has(entry.row) && skips.has(entry.row)));
  const nextGroup = warnedGroup ?? open.find((g) => g.key === current) ?? open[0];
  const checks: ImportCheck[] = [
    ...(view.headerUnsure ? [{ key: "header", label: "Choose the row that has your column names.", done: false, required: true, go: showHeaderRow, goLabel: "Choose" }] : []),
    ...(noStatuses ? [{ key: "status-column", label: "Choose another status column, or none: this one can't be read as stages.", done: false, required: true, go: showStatus, goLabel: "Choose" }] : []),
    ...(view.statuses.some((v) => !v.aside)
      ? [
          {
            key: "statuses",
            label: unread > 0 ? `Choose a stage for ${unread === 1 ? "1 status" : `${formatCount(unread)} statuses`} Coppice could not read.` : "Every status has a stage.",
            done: unread === 0,
            required: true,
            go: showStatus,
            goLabel: unread === 1 ? "Go to it" : "Go to the first one",
          },
        ]
      : []),
    ...(closed[0] + closed[1] > 0
      ? [{ key: "closed", label: closedCheckLabel(...closed), done: closedConfirmed, required: true, go: showConfirm, goLabel: "Go to the tick box" }]
      : []),
    ...(held.length > 0
      ? [
          {
            key: "held",
            label: `${formatCount(held.length)} ${held.length === 1 ? "row is" : "rows are"} held back because the sheet says they declined or not to contact them.`,
            done: heldSeen,
            required: false,
            go: () => showHeld(held[0]),
            goLabel: "Review",
          },
        ]
      : []),
    ...(groups.length > 0
      ? [
          {
            key: "duplicates",
            label: duplicatesLabel(groups.length, open.length, undecidedSkips, Boolean(warnedGroup)),
            done: open.length === 0,
            required: Boolean(warnedGroup),
            go: () => jumpTo(nextGroup.key),
            goLabel: "Review",
          },
        ]
      : []),
  ];

  return (
    <div className="lg-importer">
      <ImportSummary
        importing={importing}
        skipping={skips.size}
        skippingDuplicates={skipsAreDuplicates}
        toReview={open.length}
        undecidedSkips={undecidedSkips}
        errored={view.errors.length}
        zeroReason={zeroReason}
        checks={checks}
        onHold={checks.find((c) => c.required && !c.done)?.go}
        onJump={open.length > 0 ? () => jumpTo(nextGroup.key) : null}
        onImport={() => importNow(file, view)}
        disabled={busy || importing <= 0}
        pending={pending}
      />
      {importError && !pending && (
        <div className="lg-importerr" id={errorId} tabIndex={-1}>
          <ErrorLine>{importError.text}</ErrorLine>
          {importError.retry && (
            <button type="button" onClick={() => review(file, view.mapping, true)} className="lg-btn lg-btn-sm mt-2">
              Start the review again
            </button>
          )}
        </div>
      )}
      <ol className="lg-entries lg-impsteps" aria-label="Import steps">
        <Entry n={1} done title="File">
          <div className="lg-filerow">
            <span className="lg-filename lg-wrap-any">
              <strong>{pasted ? "Pasted cells" : file.name}</strong> · {view.rowCount.toLocaleString("en-US")} {view.rowCount === 1 ? "row" : "rows"}
              {usingSample && <span className="lg-tag lg-sampletag">Sample</span>}
            </span>
            {!demo && (
              <>
                {input}
                <label htmlFor={inputId} className="lg-linkbtn lg-filelabel">
                  Choose another file
                </label>
              </>
            )}
          </div>
          {view.encodingGuess && (
            <p className="lg-impwarn" role="note">
              <WarningIcon size={14} />
              <span>This file isn&apos;t UTF-8; Coppice read it as Windows (Western). Check the names below look right.</span>
            </p>
          )}
          <ErrorLine>{pickError}</ErrorLine>
        </Entry>

        <Entry n={2} done={!gridOpen && !previewError && !view.headerUnsure} title="Columns">
          <HeaderRow view={view} disabled={busy} onPick={(row) => !busy && review(file, null, false, row)} />
          <p className="lg-colsrow">
            <ColumnsLine view={view} />{" "}
            <button
              type="button"
              className="lg-linkbtn"
              aria-expanded={gridOpen}
              aria-controls={`${id}-grid`}
              onClick={() => {
                const opening = !gridOpen;
                setGridOpen(opening);
                // The column choices open under the extra columns, often below the fold: bring them up
                // and put the keyboard on the first one, so the press visibly does something.
                if (opening)
                  requestAnimationFrame(() => {
                    const grid = document.getElementById(`${id}-grid`);
                    grid?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
                    grid?.querySelector<HTMLElement>("button, select, input")?.focus({ preventScroll: true });
                  });
              }}
            >
              {gridOpen ? "Done" : "Change"}
            </button>
          </p>
          <UnusedColumns view={view} read={smartState.on ? smartState.freeText : []} smartOffered={Boolean(smart && guardedSmart)} />
          {view.nameAssumed && gridOpen && <p className="lg-hint">No header looked like a company name, so the first free column was used. Check it.</p>}
          <div id={`${id}-grid`} className="lg-impgridwrap" hidden={!gridOpen}>
            <ColumnsGrid
              view={view}
              disabled={busy}
              onChange={(field: ImportField, column) => {
                if (busy) return;
                const swapped = swapColumn(view.mapping, view.headers, field, column);
                if ("error" in swapped) return notify(swapped.error, "error");
                if (swapped.note) notify(swapped.note);
                review(file, swapped.mapping, true);
              }}
            />
          </div>
          {/* Statuses and the tick only matter once a row is coming in. */}
          {importing > 0 && (
            <ExtraColumns
              view={view}
              skips={skips}
              coming={comingAs}
              closedConfirmed={closedConfirmed}
              confirmClosed={(yes) => setClosedTicked(yes ? closedKey : null)}
              disabled={busy}
              apply={(mapping) => !busy && review(file, mapping, true)}
            />
          )}
          {pending && (
            <p className="lg-hint mt-2" role="status">
              Working...
            </p>
          )}
          {previewError && !pending && (
            <div className="mt-2">
              <ErrorLine>{previewError.text}</ErrorLine>
              {previewError.retry && (
                <button type="button" onClick={() => review(file, view.mapping, true)} className="lg-btn lg-btn-sm mt-2">
                  Try again
                </button>
              )}
            </div>
          )}
          {smart && guardedSmart && (
            <div data-tour="smart-switch" className="lg-smartentry">
              <Disclosure variant="inline" summary="Smart import: read notes with AI" defaultOpen={smartState.on || smartState.session !== null}>
                <SmartColumns smart={smartState} actions={guardedSmart} view={view} pending={pending} />
              </Disclosure>
            </div>
          )}
        </Entry>

        <Entry n={3} done={open.length === 0} title="Review">
          <RowProblems errors={view.errors} allFail={validRows === 0} />
          <RowWarnings warnings={view.warnings.filter((w) => !skips.has(w.row))} />
          <MalformedRows rows={view.malformed} skips={skips} choose={choose} />
          <SampleRows sample={view.sample} defaultOpen={Boolean(view.encodingGuess)} />
          <DuplicateGroups
            idPrefix={id}
            workspaceId={workspaceId}
            groups={groups}
            skips={skips}
            suggested={suggested}
            choose={choose}
            chooseMany={chooseMany}
            confirmed={confirmed}
            confirm={(keys) => setConfirmed((now) => new Set([...now, ...keys]))}
            reopen={(key) => setConfirmed((now) => new Set([...now].filter((k) => k !== key)))}
            current={current}
            setCurrent={setCurrent}
            doNotContact={doNotContact}
            details={details}
          />
          {smart && (
            <SmartReview
              smart={smartState}
              view={view}
              choose={choose}
              onYear={() => {
                const el = document.getElementById("smart-year");
                const fold = el?.closest("details");
                if (fold) fold.open = true;
                el?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
                el?.querySelector("button")?.focus({ preventScroll: true });
              }}
              groupOf={(row) => {
                const at = groups.findIndex((g) => g.rows.some((r) => r.row === row));
                return at < 0 ? undefined : { index: at + 1, jump: () => jumpTo(groups[at].key) };
              }}
            />
          )}
        </Entry>
      </ol>
    </div>
  );
}

function duplicatesLabel(all: number, open: number, skipped: number, warned: boolean): string {
  if (open === 0) return `Decide the possible duplicates (${formatCount(all)}).`;
  const what = `Decide ${formatCount(open)} possible ${open === 1 ? "duplicate" : "duplicates"}.`;
  if (warned) return `${what} A row that says not to contact the company would be skipped.`;
  return `${what} ${skipped > 0 ? "Until you do, those rows are skipped." : "Until you do, they import as shown."}`;
}

const fileLabel = (file: File, sample: boolean) => (sample ? "the sample sheet" : file.name === PASTED_FILE_NAME ? "the pasted cells" : file.name);

const lookalikeSources = (lookalikes: { reason: string; why: string; existing: ReviewSource["existing"]; rows: ReviewSource["rows"] }[]): ReviewSource[] =>
  lookalikes.map((g) => ({ reason: g.reason === "contained" ? CONTAINED_WHY : g.why, existing: g.existing, rows: g.rows }));
