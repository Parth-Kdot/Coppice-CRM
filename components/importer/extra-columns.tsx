"use client";

import { LedgerMenu } from "@/components/ledger/ledger-menu";
import { ShowMore } from "@/components/ledger/show-more";
import type { Stage } from "@/generated/prisma/enums";
import type { ImportPreview } from "@/lib/csv";
import { guessNote } from "@/lib/import-stage";
import { IMPORT_FIELDS } from "@/lib/limits";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { ImportMapping } from "@/lib/validation";

// Step 2's extra choices (components/importer/importer.tsx): the columns kept in the notes as
// "Header: value" lines, and a Status column read as stages. Every change asks for a new preview,
// the same as a column change. Code makes the first guess (lib/csv.ts guessMapping); the person sees
// every value and what it maps to, and Committed or Declined rows need their tick to import.

const columnName = (headers: string[], index: number) => headers[index]?.trim() || `Column ${index + 1}`;

// Where the summary bar's "Go to the first one" lands: a status nobody has said the meaning of, or the
// status column itself when it can't be read.
export const UNREAD_STATUS = ".lg-impstage[data-unread]";
export const STATUS_COLUMN_ID = "imp-stage-set";

export function ExtraColumns({
  view,
  skips,
  coming,
  closedConfirmed,
  confirmClosed,
  disabled,
  apply,
}: {
  view: ImportPreview;
  skips: ReadonlySet<number>;
  // How many of the rows that will be imported land in each stage (lib/import-review.ts stagesComingIn).
  coming: (stage: Stage) => number;
  closedConfirmed: boolean;
  confirmClosed: (yes: boolean) => void;
  disabled: boolean;
  apply: (mapping: ImportMapping) => void;
}) {
  const { mapping, headers } = view;
  const fieldColumns = new Set(IMPORT_FIELDS.map((f) => mapping[f]).filter((c) => c !== null));
  const more = mapping.moreNotes ?? [];
  // Columns no field reads: candidates for the notes and for the stage.
  const free = headers.map((_, i) => i).filter((i) => !fieldColumns.has(i));
  const notesCandidates = free.filter((i) => i !== mapping.stage);
  const stageColumn = mapping.stage ?? null;
  const closed = coming("COMMITTED") + coming("DECLINED");
  const open = coming("CONTACTED") + coming("REPLIED") + coming("IN_CONVERSATION");

  // A repeated header or a total starts skipped, so its status only needs a stage once it is imported.
  // The ones to decide come first.
  const statuses = view.statuses.filter((v) => !v.aside || v.rows.some((row) => !skips.has(row))).sort((a, b) => Number(b.stage === null) - Number(a.stage === null));

  const setStageColumn = (value: string) => {
    const column = value === "" ? null : Number(value);
    apply({ ...mapping, stage: column, // Left out for a new column: the server fills in code's guesses (lib/csv.ts withStageValues).
      stageValues: column === stageColumn ? mapping.stageValues : undefined, moreNotes: more.filter((c) => c !== column) });
  };
  const setValue = (key: string, stage: Stage) => {
    const values = { ...(mapping.stageValues ?? {}) };
    values[key] = stage;
    apply({ ...mapping, stageValues: values });
  };

  return (
    <div className="lg-impextra">
      {notesCandidates.length > 0 && (
        <fieldset className="lg-impextra-set" disabled={disabled}>
          <legend className="lg-maplabel">Also keep in the notes</legend>
          <p className="lg-hint">Each ticked column is added to the company&apos;s notes as a line like “Liaison: Sam”.</p>
          <ul className="lg-impextra-list">
            {notesCandidates.map((i) => (
              <li key={i}>
                <label className="lg-impcheck">
                  <input
                    type="checkbox"
                    className="lg-check"
                    checked={more.includes(i)}
                    onChange={(e) => apply({ ...mapping, moreNotes: e.target.checked ? [...more, i].sort((a, b) => a - b) : more.filter((c) => c !== i) })}
                  />
                  <span className="lg-wrap-any">{columnName(headers, i)}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {free.length > 0 && (
        <div className="lg-impextra-set" id={STATUS_COLUMN_ID}>
          <p className="lg-maplabel" id="imp-stage-col">
            What does each status mean?
          </p>
          <LedgerMenu
            block
            hideLabel
            label="Which column holds each company's status"
            value={stageColumn === null ? "" : String(stageColumn)}
            options={[{ value: "", label: "None: every company starts at Not contacted" }, ...free.map((i) => ({ value: String(i), label: columnName(headers, i) }))]}
            onChange={(value) => !disabled && setStageColumn(value)}
          />
          {stageColumn !== null && view.statuses.length === 0 && <p className="lg-hint">This column can&apos;t be read as stages: it is empty, or has more than 40 different values. Choose another one, or none.</p>}
          {stageColumn !== null && statuses.length > 0 && (
            <>
              <p className="lg-hint">What each value means. The cell itself is kept in the notes too.</p>
              <ul className="lg-impstages" aria-label="Status values and their stages">
                {statuses.map((s) => (
                  <li key={s.key} className="lg-impstage" data-unread={(s.stage === null && s.rows.some((row) => !skips.has(row))) || undefined}>
                    <span className="lg-impstage-name lg-wrap-any">
                      “{s.label}” <span className="lg-muted">({s.count.toLocaleString("en-US")} {s.count === 1 ? "row" : "rows"})</span>
                      {s.stage === null && <span className="lg-impstage-new">Coppice can&apos;t read this one. Choose its stage.</span>}
                      {guessNote(s.label, s.stage) && <span className="lg-impstage-why">{guessNote(s.label, s.stage)}</span>}
                    </span>
                    <LedgerMenu
                      block
                      hideLabel
                      label={`Stage for “${s.label}”`}
                      value={s.stage ?? ""}
                      options={[...(s.stage === null ? [{ value: "", label: "Choose a stage" }] : []), ...STAGES.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] }))]}
                      onChange={(stage) => !disabled && stage !== "" && setValue(s.key, stage as Stage)}
                    />
                  </li>
                ))}
              </ul>
              {open > 0 && (
                <div className="lg-impfollow">
                  <p className="lg-maplabel" id="imp-follow">
                    When should the companies you already emailed come back to your queue?
                  </p>
                  <LedgerMenu
                    block
                    hideLabel
                    label="When the companies you already emailed come back to your queue"
                    value={String(followUpDays(mapping))}
                    options={FOLLOW_UP_CHOICES}
                    onChange={(value) => !disabled && apply({ ...mapping, followUpDays: Number(value) })}
                  />
                  <p className="lg-hint">Contacted, Replied and In conversation rows get this follow-up date, so the backlog shows up in the queue instead of sitting undated.</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {view.doNotContact.length > 0 && (
        <section className="lg-impextra-set lg-impdnc" aria-labelledby="imp-dnc">
          <h3 id="imp-dnc" className="lg-maplabel">
            {view.doNotContact.length === 1 ? "1 row says not to contact the company" : `${view.doNotContact.length.toLocaleString("en-US")} rows say not to contact the company`}
          </h3>
          <ShowMore initial={5} label="rows" as="ul" listClassName="lg-rowlist">
            {view.doNotContact.map((d) => (
              <li key={d.row}>
                <span className="lg-wrap-any">
                  Row {d.row} ({d.name}): <q className="lg-quote">{d.says}</q>
                </span>
              </li>
            ))}
          </ShowMore>
          <label className="lg-impcheck">
            <input
              type="checkbox"
              className="lg-check"
              disabled={disabled}
              checked={!mapping.keepDoNotContact}
              onChange={(e) => apply({ ...mapping, keepDoNotContact: !e.target.checked })}
            />
            <span>Bring {view.doNotContact.length === 1 ? "it" : "them"} in as Declined, so nobody claims {view.doNotContact.length === 1 ? "it" : "them"} by mistake.</span>
          </label>
        </section>
      )}

      {closed > 0 && (
        <label className="lg-impcheck lg-impconfirm">
          <input id={CLOSED_CONFIRM_ID} type="checkbox" className="lg-check" disabled={disabled} checked={closedConfirmed} onChange={(e) => confirmClosed(e.target.checked)} />
          <span>{closedConfirmLabel(coming("COMMITTED"), coming("DECLINED"))}</span>
        </label>
      )}
    </div>
  );
}

// When companies imported mid-conversation come back: a week unless the person picks otherwise.
export const DEFAULT_FOLLOW_UP_DAYS = 7;
export const followUpDays = (mapping: ImportMapping) => mapping.followUpDays ?? DEFAULT_FOLLOW_UP_DAYS;
const FOLLOW_UP_CHOICES = [
  { value: "3", label: "In 3 days" },
  { value: "7", label: "In a week" },
  { value: "14", label: "In 2 weeks" },
  { value: "30", label: "In a month" },
  { value: "0", label: "Don't set a date" },
];

// The id of the "Yes, import ... as Declined" checkbox, so the summary bar's "below" can bring it into view.
export const CLOSED_CONFIRM_ID = "imp-closed-confirm";

// "1 row as Declined", "3 rows as Committed and 1 as Declined": only the stages that occur.
function closedRows(committed: number, declined: number): string {
  const rows = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "row" : "rows"}`;
  if (committed > 0 && declined > 0) return `${rows(committed)} as Committed and ${declined.toLocaleString("en-US")} as Declined`;
  return committed > 0 ? `${rows(committed)} as Committed` : `${rows(declined)} as Declined`;
}

function closedConfirmLabel(committed: number, declined: number): string {
  const one = committed + declined === 1;
  return `Yes, import ${closedRows(committed, declined)}. Nobody can claim ${one ? "it" : "them"} or log outreach until someone reopens ${one ? "it" : "them"}.`;
}

// The summary bar's check for that box: "Confirm 1 row as Committed and 9 as Declined."
export function closedCheckLabel(committed: number, declined: number): string {
  return `Confirm ${closedRows(committed, declined)}.`;
}
