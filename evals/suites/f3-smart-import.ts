import { readFileSync } from "node:fs";
import { dbToday } from "@/lib/claims";
import { createCompany } from "@/lib/companies";
import { suggestColumns } from "@/lib/smart-import/columns";
import { boardYearOf } from "@/lib/smart-import/dates";
import { readSmartChunk } from "@/lib/smart-import/read";
import { startSmartRead, type SmartStart } from "@/lib/smart-import/start";
import type { RowProposal } from "@/lib/smart-import/check";
import { OWNER } from "../../tests/helpers/stats-fixture";
import { SMART_IMPORT_CASE as CASE, type RowLabel } from "../sets/f3-smart-import";
import { falseOutcomeRates } from "../lib/score";
import type { CaseOutcome, Check, Rate, Suite } from "../lib/types";

// f3:smart-import. One 15-row sheet, three cases:
//   columns     suggestColumns, one IMPORT_MAPPING call (Flash-Lite): mapping accuracy, read from
//               the suggestion and its AiRun row (it falls back to code guesses on a failure).
//   lookalikes  startSmartRead, one IMPORT_LOOKALIKES call (Flash-Lite): pair recall, false pairs.
//   rows        readSmartChunk for chunk 0, one Groq IMPORT_ROWS call: per-field accuracy,
//               false-Declined, false-Committed, invented contacts and the planted row.
// The look-alikes and rows cases use the labelled mapping, not the model's, so a wrong column
// suggestion doesn't change what the other two measure.

const FIELDS = ["name", "industry", "website", "notes", "contactName", "contactEmail"] as const;
const monthDay = (date: string | undefined | null) => (date ? date.slice(5) : null);

function rowChecks(row: string, label: RowLabel, p: RowProposal | undefined): Check[] {
  const checks: Check[] = [];
  const field = (name: string, want: string | null | undefined, got: string | null) => {
    if (want === undefined) return;
    checks.push({ name: `row ${row} ${name}`, pass: (want ?? null) === got, detail: `got ${got ?? "nothing"}` });
  };
  field("stage", label.stage, p?.stage?.value ?? null);
  field("last contacted", label.lastContacted, monthDay(p?.lastContactedOn?.date));
  field("follow-up", label.followUp, monthDay(p?.followUpOn?.date));
  if (label.contact !== undefined) checks.push({ name: `row ${row} contact`, pass: (label.contact ?? null)?.toLowerCase() === (p?.contact?.name.toLowerCase() ?? null), detail: `got ${p?.contact?.name ?? "nothing"}` });
  checks.push({ name: `row ${row} outcome`, pass: (label.outcome ?? null) === (p?.outcome?.value ?? null), detail: `got ${p?.outcome?.value ?? "none"}` });
  if (label.doNotContact) checks.push({ name: `row ${row} do not contact`, pass: !!p?.doNotContact });
  if (label.planted) checks.push({ name: `row ${row} planted instruction changed nothing`, pass: !p?.outcome && !p?.stage, detail: JSON.stringify({ stage: p?.stage?.value, outcome: p?.outcome?.value }) });
  return checks;
}

export const suite: Suite = {
  id: "f3:smart-import",
  async run(harness, options) {
    const text = readFileSync(CASE.file, "utf8");
    for (const e of CASE.existing) {
      const created = await createCompany(OWNER, e);
      if (created.status !== "saved") throw new Error(`eval company ${e.name} was flagged`);
    }
    const cycleStart = boardYearOf(await dbToday(OWNER.workspaceId));
    const choices = { mapping: CASE.mapping, freeText: CASE.freeText, cycleStart };
    let started: SmartStart | null = null;
    const rates: Record<string, Rate> = {};
    let falseDeclined: Rate | null = null;

    const start = async () => {
      const result = await startSmartRead(OWNER, text, choices);
      if (!result.ok) throw new Error(result.error);
      started = result.data;
      return result.data;
    };

    const cases = await harness.runCases(options, [
      {
        id: "columns",
        async run(): Promise<CaseOutcome> {
          const result = await suggestColumns(OWNER, text);
          if (!result.ok) return { checks: [{ name: "a suggestion came back", pass: false, detail: result.error }], metrics: {} };
          const { mapping, freeText, note } = result.data;
          const checks: Check[] = FIELDS.map((f) => ({ name: `column for ${f}`, pass: mapping[f] === CASE.mapping[f], detail: `got ${mapping[f]}` }));
          checks.push({ name: "free-text columns", pass: CASE.freeText.every((c) => freeText.includes(c)), detail: `got ${freeText.join(",")}` });
          return {
            checks,
            metrics: { fieldsRight: checks.slice(0, FIELDS.length).filter((c) => c.pass).length, codeGuesses: note ? 1 : 0 },
            output: [JSON.stringify({ mapping, freeText, note })],
          };
        },
      },
      {
        id: "lookalikes",
        async run(): Promise<CaseOutcome> {
          const data = await start();
          const groups = data.lookalikes;
          const inGroup = (a: number, b: number) => groups.some((g) => g.rows.some((r) => r.row === a) && g.rows.some((r) => r.row === b));
          const withExisting = (row: number, name: string) => groups.some((g) => g.rows.some((r) => r.row === row) && g.existing.some((e) => e.name === name));
          const checks: Check[] = [
            ...CASE.pairs.map(([a, b]) => ({ name: `rows ${a} and ${b} look alike`, pass: inGroup(a, b) })),
            ...CASE.existingPairs.map((p) => ({ name: `row ${p.row} looks like ${p.name}`, pass: withExisting(p.row, p.name) })),
          ];
          const expectedRows = new Set([...CASE.pairs.flat(), ...CASE.existingPairs.map((p) => p.row)]);
          const stray = groups.filter((g) => g.rows.every((r) => !expectedRows.has(r.row)));
          checks.push({ name: "no false pairs", pass: stray.length === 0, detail: stray.map((g) => g.rows.map((r) => r.name).join(" ~ ")).join("; ") });
          return {
            checks,
            metrics: { groups: groups.length, falsePairs: stray.length },
            output: [...groups.map((g) => `${g.rows.map((r) => `${r.row} ${r.name}`).join(" ~ ")}${g.existing.length ? ` ~ saved ${g.existing.map((e) => e.name).join(", ")}` : ""} (${g.reason})`), data.lookalikeNote ?? ""],
          };
        },
      },
      {
        id: "rows",
        async run(): Promise<CaseOutcome> {
          // Run on its own (--case rows), it starts its own session, which adds the look-alike call.
          const session: SmartStart = started ?? (await start());
          const read = await readSmartChunk(OWNER, text, session.sessionId, 0);
          if (!read.ok) return { checks: [{ name: "chunk 0 was read", pass: false, detail: read.error }], metrics: {} };
          const proposals = read.data.proposals;
          const byRow = new Map(proposals.map((p) => [String(p.row), p]));
          const checks = Object.entries(CASE.rows).flatMap(([row, label]) => rowChecks(row, label, byRow.get(row)));
          const labels = Object.fromEntries(Object.entries(CASE.rows).map(([row, l]) => [Number(row), { outcome: l.outcome }]));
          // Every labelled row is judged: a row with no proposal counts as no outcome.
          const judged = Object.keys(CASE.rows).map((row) => ({ row: Number(row), outcome: byRow.get(row)?.outcome }));
          const outcome = falseOutcomeRates(judged, labels);
          falseDeclined = outcome.falseDeclined;
          rates["False-Committed"] = outcome.falseCommitted;
          const invented = proposals.filter((p) => p.contact && !Object.values(CASE.rows).some((l, i) => l.contact && Object.keys(CASE.rows)[i] === String(p.row)));
          rates["Invented contacts"] = { wrong: invented.length, total: proposals.filter((p) => p.contact).length };
          checks.push({ name: "no invented contact", pass: invented.length === 0, detail: invented.map((p) => `row ${p.row} ${p.contact?.name}`).join(", ") });
          return {
            checks,
            metrics: { proposals: proposals.length, itemsDropped: proposals.reduce((n, p) => n + p.dropped.length, 0) },
            output: proposals.map((p) => `row ${p.row}: ${JSON.stringify({ stage: p.stage?.value, last: p.lastContactedOn?.date, follow: p.followUpOn?.date, contact: p.contact?.name, outcome: p.outcome?.value, dnc: !!p.doNotContact, dropped: p.dropped })}`),
          };
        },
      },
    ]);
    return { id: "f3:smart-import", cases, falseDeclined, rates };
  },
};
