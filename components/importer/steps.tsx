import type { ReactNode } from "react";
import { ImportChoice } from "@/components/importer/choice";
import { Disclosure } from "@/components/ledger/disclosure";
import { WarningIcon } from "@/components/ledger/icons";
import { LedgerMenu } from "@/components/ledger/ledger-menu";
import { Tick } from "@/components/ledger/marks";
import { ShowMore } from "@/components/ledger/show-more";
import type { ImportPreview } from "@/lib/csv";
import { IMPORT_FIELDS, type ImportField } from "@/lib/limits";
import type { ImportMapping } from "@/lib/validation";

// The import's pieces (components/importer/importer.tsx): a step of the review, the column check of
// step 2, and the rows that can't be imported (or import with a note) in step 3.

// One step of the review: its number in the margin (a tick once it needs nothing more), a heading
// and the body. The margin is dropped on a phone (import.css).
export function Entry({ n, done, title, children }: { n: number; done: boolean; title: string; children?: ReactNode }) {
  return (
    <li className="lg-step lg-impstep" data-state={done ? "done" : "set"}>
      <div className="lg-step-margin" aria-hidden="true">
        <span className="lg-step-no">{done ? <Tick size={20} auto={false} className="lg-tick-still" /> : n}</span>
      </div>
      <div className="lg-step-body">
        <h2 className="lg-step-h">
          <span className="sr-only">Step {n}: </span>
          {title}
        </h2>
        {children}
      </div>
    </li>
  );
}

const FIELD_LABELS: Record<ImportField, string> = {
  name: "Company name",
  industry: "Industry",
  website: "Website",
  notes: "Notes",
  contactName: "Contact name",
  contactEmail: "Contact email",
};

const columnName = (headers: string[], index: number | null) => (index === null ? "Not in this file" : headers[index]?.trim() || `Column ${index + 1}`);

const SHORT_LABELS: Record<ImportField, string> = {
  name: "Company",
  industry: "Industry",
  website: "Website",
  notes: "Notes",
  contactName: "Contact",
  contactEmail: "Email",
};

// "Company, Industry and Website"
const joinAnd = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const sameName = (header: string, field: ImportField) => {
  const h = header.trim().toLowerCase();
  return h === FIELD_LABELS[field].toLowerCase() || h === SHORT_LABELS[field].toLowerCase();
};

// Step 2 as one sentence, and Change for the full grid. When every column has the field's own name:
// "Reading Company, Industry and Website from your columns of the same name." Otherwise only the ones
// that differ are named: "Reading Company from "Org" and Email from "E-mail"."
export function ColumnsLine({ view }: { view: ImportPreview }) {
  const used = IMPORT_FIELDS.filter((f) => view.mapping[f] !== null && view.mapping[f] !== undefined);
  const differ = used.filter((f) => !sameName(view.headers[view.mapping[f] as number] ?? "", f));
  if (differ.length === 0) {
    return <span className="lg-colsline">Reading {joinAnd(used.map((f) => SHORT_LABELS[f]))} from your columns of the same name.</span>;
  }
  return (
    <span className="lg-colsline">
      Reading{" "}
      {differ.map((f, i) => (
        <span key={f} className="lg-colpair">
          {SHORT_LABELS[f]} from <strong className="lg-wrap-any">&ldquo;{columnName(view.headers, view.mapping[f])}&rdquo;</strong>
          {i < differ.length - 2 ? ", " : i === differ.length - 2 ? " and " : ""}
        </span>
      ))}
      {differ.length < used.length ? ", and the rest from columns of the same name." : "."}
    </span>
  );
}

// The columns no field uses: they are not imported, and saying so beats dropping them silently (a
// "Stage" or "Last contacted" column, say). `read`: columns Smart import is reading anyway.
export function UnusedColumns({ view, read = [], smartOffered }: { view: ImportPreview; read?: number[]; smartOffered: boolean }) {
  const used = new Set([...IMPORT_FIELDS.map((f) => view.mapping[f]), ...(view.mapping.moreNotes ?? []), view.mapping.stage ?? null].filter((c) => c !== null));
  const unused = view.headers.map((_, i) => i).filter((i) => !used.has(i) && !read.includes(i));
  if (unused.length === 0) return null;
  const names = unused.map((i) => `“${columnName(view.headers, i)}”`).join(", ");
  return (
    <p className="lg-hint lg-unusedcols" role="note">
      Not imported: {names}.{" "}
      {smartOffered
        ? "Smart import below can read stages, dates and notes out of columns like these."
        : unused.length === 1
          ? "Choose it as Notes under Change, or tick it below to keep it in the notes."
          : "Choose one of them as Notes under Change, or tick them below to keep them in the notes."}
    </p>
  );
}

// The full grid: which column fills each field. A column already in use says which field it fills,
// so choosing it (a swap) is no surprise. A change asks the importer for a new preview.
export function ColumnsGrid({ view, disabled, onChange }: { view: ImportPreview; disabled: boolean; onChange: (field: ImportField, column: number | null) => void }) {
  return (
    <fieldset className="lg-mapgrid lg-mapset" disabled={disabled}>
      <legend className="sr-only">Which column fills each field</legend>
      {IMPORT_FIELDS.map((field) => {
        const none = field === "name" ? [] : [{ value: "", label: "Not in this file" }];
        const columns = view.headers.map((header, index) => {
          const holder = IMPORT_FIELDS.find((f) => f !== field && view.mapping[f] === index);
          return { value: String(index), label: header.trim() || `Column ${index + 1}`, hint: holder ? `Now ${FIELD_LABELS[holder]}; they swap` : undefined };
        });
        const current = view.mapping[field];
        return (
          <div key={field}>
            <p className="lg-maplabel" aria-hidden="true">
              {FIELD_LABELS[field]}
              {field === "name" ? " (required)" : ""}
            </p>
            <LedgerMenu
              block
              hideLabel
              label={FIELD_LABELS[field]}
              value={current === null || current === undefined ? "" : String(current)}
              options={[...none, ...columns]}
              onChange={(value) => onChange(field, value === "" ? null : Number(value))}
            />
          </div>
        );
      })}
    </fieldset>
  );
}

// Swaps instead of refusing: choosing a column another field uses gives that field "Not in this
// file" (or, for the company name, which must have a column, this field's old column). Returns the
// new mapping and a sentence saying what moved, or a reason it can't.
export function swapColumn(mapping: ImportMapping, headers: string[], field: ImportField, column: number | null): { mapping: ImportMapping; note: string | null } | { error: string } {
  const next: Record<ImportField, number | null> = { ...mapping, [field]: column };
  let note: string | null = null;
  const holder = column === null ? undefined : IMPORT_FIELDS.find((f) => f !== field && mapping[f] === column);
  if (holder) {
    const named = `“${columnName(headers, column)}”`;
    if (holder === "name") {
      const old = mapping[field];
      if (old === null) return { error: `${named} is the company name. Choose another column for Company name first.` };
      next.name = old;
      note = `${named} now fills ${FIELD_LABELS[field]}; Company name takes “${columnName(headers, old)}”.`;
    } else {
      next[holder] = null;
      note = `${named} now fills ${FIELD_LABELS[field]}. ${FIELD_LABELS[holder]} is set to Not in this file.`;
    }
  }
  // A column taken for a field leaves the extra notes and the stage column.
  const taken = (c: number) => column !== null && c === column;
  const cleaned = { ...(next as ImportMapping), moreNotes: mapping.moreNotes?.filter((c) => !taken(c)) };
  if (mapping.stage !== undefined && mapping.stage !== null && taken(mapping.stage)) {
    cleaned.stage = null;
    note = `${note ? `${note} ` : ""}The stages are no longer read from it.`;
  }
  return { mapping: cleaned, note };
}

// Step 3: every row that can't be imported, and why. Folded, unless no row can be imported.
export function RowProblems({ errors, allFail }: { errors: ImportPreview["errors"]; allFail: boolean }) {
  if (errors.length === 0) return null;
  const rows = errors.length === 1 ? "row" : "rows";
  return (
    <Disclosure variant="inline" className="lg-impnote" summary={`${errors.length.toLocaleString("en-US")} ${rows} can't be imported`} defaultOpen={allFail}>
      <p className="lg-hint">Fix {errors.length === 1 ? "it" : "them"} in the sheet and choose the file again.</p>
      <ShowMore initial={20} label="rows" as="ul" listClassName="lg-rowlist">
        {errors.map((e) => (
          <li key={e.row} className="lg-late">
            <WarningIcon size={14} />
            <span>
              Row {e.row}
              {e.name ? ` (${e.name})` : ""}: {e.messages.join(" ")}
            </span>
          </li>
        ))}
      </ShowMore>
    </Disclosure>
  );
}

// Rows that import with a bad email or website moved to the notes, or a contact's name filled in.
// They never block the row.
export function RowWarnings({ warnings }: { warnings: ImportPreview["warnings"] }) {
  if (warnings.length === 0) return null;
  return (
    <Disclosure variant="inline" className="lg-impnote" summary={`${warnings.length.toLocaleString("en-US")} ${warnings.length === 1 ? "row" : "rows"} worth a look: contacts and websites`}>
      <p className="lg-hint">These rows still import.</p>
      <ShowMore initial={20} label="rows" as="ul" listClassName="lg-rowlist">
        {warnings.map((w) => (
          <li key={w.row}>
            <span>
              Row {w.row} ({w.name}): {w.messages.join(" ")}
            </span>
          </li>
        ))}
      </ShowMore>
    </Disclosure>
  );
}

// Rows that look like a broken line (lib/csv.ts malformedReason): each with its reason and a Skip /
// Import switch, Skip suggested and chosen to start with, so junk never imports silently.
export function MalformedRows({
  rows,
  skips,
  choose,
}: {
  rows: ImportPreview["malformed"];
  skips: Set<number>;
  choose: (row: number, skip: boolean) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="lg-malformed" aria-labelledby="imp-malformed-h">
      <h3 id="imp-malformed-h" className="lg-h3">
        <WarningIcon size={16} /> {rows.length === 1 ? "1 row may not be a company" : `${rows.length.toLocaleString("en-US")} rows may not be companies`}
      </h3>
      <p className="lg-hint">Skipped unless you choose to import {rows.length === 1 ? "it" : "them"}.</p>
      <ShowMore initial={10} label="rows" as="ul" listClassName="lg-malformed-list">
        {rows.map((m) => (
          <li key={m.row} className="lg-malformed-row">
            <p className="lg-wrap-any">
              <strong>Row {m.row}</strong> <span className="lg-malformed-name">{m.name}</span>
            </p>
            <p className="lg-hint">{m.reason}</p>
            <ImportChoice
              layout="list"
              question="What should happen to this row?"
              value={skips.has(m.row) ? "skip" : "import"}
              onChange={(value) => choose(m.row, value === "skip")}
              options={[
                { value: "skip", label: "Skip", suggested: true },
                { value: "import", label: "Import anyway" },
              ]}
            />
          </li>
        ))}
      </ShowMore>
    </section>
  );
}
