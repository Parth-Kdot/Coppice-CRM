"use client";

import { useState } from "react";
import { Disclosure } from "@/components/ledger/disclosure";
import { StageGlyph } from "@/components/ledger/icons";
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
// the same as a column change. Code makes the first guess (lib/csv.ts guessMapping). The person sees how
// many companies land in each stage, is asked only about the answers code can't place, and can open the
// full list. Committed or Declined rows need their tick to import.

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
  const [asked, setAsked] = useState<string[]>([]);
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
    // An answer that was asked about stays where it is once it is given.
    if (toAsk.some((s) => s.key === key)) setAsked((keys) => (keys.includes(key) ? keys : [...keys, key]));
    const values = { ...(mapping.stageValues ?? {}) };
    values[key] = stage;
    apply({ ...mapping, stageValues: values });
  };

  const readable = stageColumn !== null && view.statuses.length > 0;
  // Only what code couldn't place, or placed with a doubt, is put in front of the person. Everything
  // else is counted by stage, with the full list a press away.
  const toAsk = statuses.filter((s) => s.stage === null || guessNote(s.label, s.stage) || asked.includes(s.key));
  const settled = statuses.filter((s) => !toAsk.includes(s));
  const unread = statuses.filter((s) => s.stage === null).length;
  const groups = STAGES.map((stage) => {
    const here = settled.filter((s) => s.stage === stage);
    return { stage, count: coming(stage), words: here.map((s) => s.label).filter((l) => l.trim().toLowerCase() !== STAGE_LABELS[stage].toLowerCase()) };
  }).filter((g) => g.count > 0);

  const columnPicker = (
    <LedgerMenu
      block
      hideLabel
      label="Which column says where each company stands"
      value={stageColumn === null ? "" : String(stageColumn)}
      options={[{ value: "", label: "No column: everyone starts at Not contacted" }, ...free.map((i) => ({ value: String(i), label: columnName(headers, i) }))]}
      onChange={(value) => !disabled && setStageColumn(value)}
    />
  );
  const row = (s: (typeof statuses)[number]) => {
    const note = guessNote(s.label, s.stage);
    return (
      <li key={s.key} className="lg-impstage" data-unread={(s.stage === null && s.rows.some((r) => !skips.has(r))) || undefined}>
        <span className="lg-impstage-name lg-wrap-any">
          “{s.label}” <span className="lg-muted">{s.count === 1 ? "1 company" : `${s.count.toLocaleString("en-US")} companies`}</span>
          {note && <span className="lg-impstage-why">{note}</span>}
        </span>
        <LedgerMenu
          block
          hideLabel
          label={`Where companies marked “${s.label}” go`}
          value={s.stage ?? ""}
          options={[...(s.stage === null ? [{ value: "", label: "Pick where they stand" }] : []), ...STAGES.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] }))]}
          onChange={(stage) => !disabled && stage !== "" && setValue(s.key, stage as Stage)}
        />
      </li>
    );
  };

  return (
    <div className="lg-impextra">
      {notesCandidates.length > 0 && (
        <fieldset className="lg-impextra-set" disabled={disabled}>
          <legend className="lg-maplabel">Also keep in the notes</legend>
          <p className="lg-hint">Untick anything you don&apos;t need.</p>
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
            Where does each company stand?
          </p>
          {!readable && (
            <>
              <p className="lg-hint">
                {stageColumn === null
                  ? "If a column in your sheet says who replied or said yes, pick it. If not, everyone starts at Not contacted."
                  : `“${columnName(headers, stageColumn)}” is empty or has too many different answers. Pick another column, or none.`}
              </p>
              {columnPicker}
            </>
          )}
          {readable && (
            <>
              <p className="lg-hint">Your “{columnName(headers, stageColumn)}” column already says, so Coppice put each company in the right place on your board.</p>
              {toAsk.length > 0 && (
                <div className="lg-impask">
                  <p className="lg-impask-h">{unread > 0 ? `${unread === 1 ? "One answer" : `${unread} answers`} Coppice wasn't sure about:` : "Check these:"}</p>
                  <ul className="lg-impstages" aria-label="Answers to check">
                    {toAsk.map((s) => row(s))}
                  </ul>
                </div>
              )}
              {groups.length > 0 && (
                <ul className="lg-impgroups" aria-label="Where your companies go">
                  {groups.map((g) => (
                    <li key={g.stage}>
                      <StageGlyph stage={g.stage} size={18} aria-hidden="true" />
                      <span>
                        <b>{g.count.toLocaleString("en-US")}</b> {STAGE_LABELS[g.stage]}
                      </span>
                      {g.words.length > 0 && <span className="lg-muted lg-wrap-any">your sheet says {g.words.map((w) => `“${w}”`).join(", ")}</span>}
                    </li>
                  ))}
                </ul>
              )}
              <Disclosure variant="inline" summary="Something's wrong? Change it" className="lg-impfix">
                <div className="lg-impfix-body">
                  <p className="lg-maplabel">Read this from</p>
                  {columnPicker}
                  {settled.length > 0 && (
                    <>
                      <div className="lg-impstage lg-impstage-heads" aria-hidden="true">
                        <span>When your sheet says</span>
                        <span>Put the company in</span>
                      </div>
                      <ul className="lg-impstages" aria-label="What your sheet says and where the company goes">
                        {settled.map((s) => row(s))}
                      </ul>
                    </>
                  )}
                </div>
              </Disclosure>
              {open > 0 && (
                <div className="lg-impfollow">
                  <p className="lg-maplabel" id="imp-follow">
                    When do you want to follow up with the {open.toLocaleString("en-US")} you already contacted?
                  </p>
                  <LedgerMenu
                    block
                    hideLabel
                    label="When to follow up with the companies you already contacted"
                    value={String(followUpDays(mapping))}
                    options={FOLLOW_UP_CHOICES}
                    onChange={(value) => !disabled && apply({ ...mapping, followUpDays: Number(value) })}
                  />
                  <p className="lg-hint">They show up in your queue that day.</p>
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
