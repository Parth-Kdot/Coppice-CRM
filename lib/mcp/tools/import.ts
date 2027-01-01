import type { z } from "zod";
import type { Stage } from "@/generated/prisma/client";
import { previewImport, runImport, type CheckedRow, type ImportPreview } from "@/lib/csv";
import { DEMO_REFUSAL, isDemoWorkspace } from "@/lib/demo/create";
import { MCP_IMPORT_SEEN_MAX_BYTES, type mcpPreviewImportSchema, type mcpRunImportSchema } from "@/lib/validation";
import { dayRefusal, importSaves } from "@/lib/write-limits";
import { confirmNeeded, fail, fromResult, ok, openWorkspace, recordActivity, refusedBy, untrusted, type McpPrincipal, type ToolResult } from "./shared";

// Group I, CSV import from text, in the app's two steps: preview_import shows what would happen
// and finds look-alikes, run_import does it, in one transaction, with the choices the preview
// gave. Both go through lib/csv.ts, so the row checks, the duplicate rules and the limits are the
// app's own. The text is capped under the request body limit, so a bigger sheet is split.

// What one answer lists of each kind of row before saying there are more.
const SHOWN = 200;

type Capped<T> = { shown: T[]; cut: number };
const cap = <T>(rows: readonly T[]): Capped<T> => ({ shown: rows.slice(0, SHOWN), cut: Math.max(0, rows.length - SHOWN) });

const rowOut = (r: CheckedRow) => ({
  row: r.row,
  name: untrusted(r.company.name),
  industry: untrusted(r.company.industry),
  website: untrusted(r.company.website),
  notes: untrusted(r.company.notes),
  contact: r.contact ? { name: untrusted(r.contact.name), email: untrusted(r.contact.email), title: untrusted(r.contact.title) } : null,
  // The messages can quote a cell (a name made from an email, for one), so they are wrapped too.
  problems: r.errors.map((m) => untrusted(m)),
  leftOut: r.warnings.map((m) => untrusted(m)),
});

const existingOut = (c: { id: string; name: string; website: string | null; archived: boolean }) => ({
  id: c.id,
  name: untrusted(c.name),
  website: untrusted(c.website),
  archived: c.archived,
});

function rowsByStage(preview: ImportPreview): Partial<Record<Stage, number>> {
  const counts = { ...preview.stageCounts };
  const staged = Object.entries(counts).reduce((n, [stage, count]) => n + (stage === "NOT_CONTACTED" ? 0 : (count ?? 0)), 0);
  const notContacted = preview.names.length - staged;
  if (notContacted > 0) counts.NOT_CONTACTED = notContacted;
  return counts;
}

export function previewAnswer(preview: ImportPreview): ToolResult {
  const errors = cap(preview.errors);
  const warnings = cap(preview.warnings);
  const names = cap(preview.names);
  const groups = cap(preview.groups);
  const contained = cap(preview.contained);
  const labels = cap(preview.labels);
  const toCheck = cap(preview.malformed);
  const doNotContact = cap(preview.doNotContact);
  const unread = preview.statuses.some((v) => !v.aside && v.stage === null);
  const cutLists = [
    ["rows with problems", errors.cut, preview.errors.length],
    ["rows with something left out", warnings.cut, preview.warnings.length],
    ["rows to check", toCheck.cut, preview.malformed.length],
    ["do-not-contact rows", doNotContact.cut, preview.doNotContact.length],
    ["importable rows", names.cut, preview.names.length],
    ["groups of look-alikes", groups.cut, preview.groups.length],
    ["names inside other names", contained.cut, preview.contained.length],
    ["labels of grouped rows", labels.cut, preview.labels.length],
  ] as const;
  const cut = cutLists.filter(([, n]) => n > 0).map(([what, , all]) => `${what} (${all} in all)`);
  return ok({
    headers: preview.headers.map((h) => untrusted(h)),
    mapping: preview.mapping,
    // The row the column names were read from (1 is the first) and what was above it, which is not
    // imported. If it is the wrong row, preview again with headerRow in the mapping.
    headerRow: preview.headerRow,
    headerRowIsUnsure: preview.headerUnsure,
    rowsAboveHeader: preview.above.map((text) => untrusted(text)),
    nameColumnWasGuessed: preview.nameAssumed,
    // Columns nothing reads: they are not imported. moreNotes in the mapping keeps columns in the notes.
    notImported: preview.notImported.map((h) => untrusted(h)),
    // The stage column's values (lower case, as stageValues takes them), with code's mapping.
    // Show these to the person; null means nobody has said what it means, and run_import refuses its rows.
    statuses: preview.statuses.filter((v) => !v.aside).map((v) => ({ value: untrusted(v.key), rows: v.count, stage: v.stage })),
    // Every importable row, by the stage it would land in. Rows with no stage value (a blank
    // status cell, or no stage column) land in NOT_CONTACTED, so they are counted there too.
    rowsByStage: rowsByStage(preview),
    rowCount: preview.rowCount,
    importableRows: preview.names.length,
    rowsWithProblems: preview.errors.length,
    sample: preview.sample.map(rowOut),
    errors: errors.shown.map((e) => ({ row: e.row, name: untrusted(e.name), problems: e.messages.map((m) => untrusted(m)) })),
    warnings: warnings.shown.map((w) => ({ row: w.row, name: untrusted(w.name), leftOut: w.messages.map((m) => untrusted(m)) })),
    // These rows say not to contact the company, so they import as DECLINED unless the mapping says keepDoNotContact.
    doNotContact: doNotContact.shown.map((d) => ({ row: d.row, name: untrusted(d.name), says: untrusted(d.says) })),
    // Totals, repeated headers and broken lines: in defaultSkips, so tell the person about them.
    rowsToCheck: toCheck.shown.map((m) => ({ row: m.row, name: untrusted(m.name), why: untrusted(m.reason) })),
    lookAlikes: groups.shown.map((g) => ({ rows: g.rows, matchedOn: g.matchedOn, alreadyInCoppice: g.existing.map(existingOut) })),
    groupedRows: labels.shown.map((l) => ({ row: l.row, name: untrusted(l.name), website: untrusted(l.website) })),
    nameInsideOtherName: contained.shown.map((c) => ({
      rows: c.rows.map((r) => ({ row: r.row, name: untrusted(r.name), website: untrusted(r.website) })),
      alreadyInCoppice: c.existing.map(existingOut),
      why: untrusted(c.why),
    })),
    // Send these back to run_import: the rows to leave out by default, and the existing look-alikes the person has now seen.
    defaultSkips: preview.defaultSkips,
    seen: preview.seen,
    importableNames: names.shown.map((n) => ({ row: n.row, name: untrusted(n.name) })),
    ...(cut.length > 0
      ? { more: `Only the first ${SHOWN} are listed for: ${cut.join(", ")}. defaultSkips and seen are complete. Fix the file and preview again to see the rest.` }
      : {}),
    next:
      Buffer.byteLength(JSON.stringify(preview.seen)) > MCP_IMPORT_SEEN_MAX_BYTES
        ? "This file has more look-alikes of saved companies than one import call can carry. Split it into smaller parts and preview each part."
        : unread
          ? "Some statuses have no stage. Ask the person what each one means, put the answers in stageValues, and preview again with that mapping."
        : (preview.stageCounts.COMMITTED ?? 0) + (preview.stageCounts.DECLINED ?? 0) > 0
          ? "Show the person the problems, the look-alikes and the statuses with their stages. Some rows would import as COMMITTED or DECLINED: set closedConfirmed: true in the mapping only after the person says those are right. Then call run_import with the same csv, mapping, the rows to skip, seen, and confirm: true once they agree."
          : "Show the person the problems and look-alikes. After they decide which rows to skip, call run_import with the same csv, mapping, the rows to skip, seen, and confirm: true once they agree.",
  });
}

export async function previewImportTool(principal: McpPrincipal, args: z.infer<typeof mcpPreviewImportSchema>): Promise<ToolResult> {
  const gate = await openWorkspace(principal, args.workspaceId, "read");
  if (gate.refused) return gate.refused;
  const { member } = gate;
  // A demo copy can't get an assistant (the consent page treats its visitor as signed out); this is the backstop.
  if (await isDemoWorkspace(member.workspaceId)) return refusedBy(DEMO_REFUSAL);
  const result = await previewImport(member, args.csv, args.mapping ?? null);
  return fromResult(result, previewAnswer);
}

export async function runImportTool(principal: McpPrincipal, args: z.infer<typeof mcpRunImportSchema>): Promise<ToolResult> {
  // The decision needs no database read, so asking never uses up one of the person's changes.
  if (args.confirm !== true) {
    return confirmNeeded(
      "run_import",
      "This adds every row you did not skip to the shared board as new companies, with their contacts. There is no bulk undo: each company would have to be archived one by one.",
    );
  }
  const gate = await openWorkspace(principal, args.workspaceId, "action");
  if (gate.refused) return gate.refused;
  const { member } = gate;
  if (await isDemoWorkspace(member.workspaceId)) return refusedBy(DEMO_REFUSAL);
  const refusal = await dayRefusal(member.userId, importSaves(args.csv));
  if (refusal) return fail(refusal);
  const result = await runImport(member, args.csv, args.mapping, args.skip, args.seen);
  if (!result.ok) return refusedBy(result.error);
  // The activity list says that an import ran: no company or target is named, and an import that
  // added nothing writes no row.
  if (result.data.imported > 0) await recordActivity(principal, member, { tool: "run_import", action: "imported" });
  return ok({ imported: result.data.imported, skipped: result.data.skipped, leftOutWithProblems: result.data.errored });
}
