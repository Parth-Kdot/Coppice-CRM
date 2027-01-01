"use server";

import { revalidatePath } from "next/cache";
import { failure } from "@/lib/action-failure";
import { requireMembership } from "@/lib/authz";
import { refuseInDemo } from "@/lib/demo/create";
import * as csv from "@/lib/csv";
import { readCsvFile, readFile } from "@/lib/csv-file";
import { SAMPLE_CSV, sampleFlagSchema } from "@/lib/import-sample";
import { archiveSamples, importSamples } from "@/lib/import-sample-server";
import { previewImportSchema, runImportSchema, workspaceIdSchema, type ActionResult } from "@/lib/validation";
import { importSaves, limitDay, limitWrites } from "@/lib/write-limits";

// Both steps send the file itself; the server parses and checks it again every time (lib/csv.ts).
// Any member may import.
//
// "sample=1" reads Coppice's own sample sheet (lib/import-sample.ts) instead of the uploaded file,
// whatever was sent with it. That is also the one import a demo copy allows: it takes in nothing
// from outside, so a visitor can run the whole flow without a file of their own.

export async function previewImport(_prev: ActionResult<csv.ImportPreview> | null, form: FormData): Promise<ActionResult<csv.ImportPreview>> {
  const parsed = previewImportSchema.safeParse({ workspaceId: form.get("workspaceId"), mapping: form.get("mapping"), headerRow: form.get("headerRow") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, mapping, headerRow } = parsed.data;

  try {
    const { userId } = await requireMembership(workspaceId);
    await limitWrites(userId, "import");
    if (sampleFlagSchema.parse(form.get("sample")) === "1") return await csv.previewImport({ userId, workspaceId }, SAMPLE_CSV, mapping);
    await refuseInDemo(workspaceId);
    const read = await readCsvFile(form);
    if (!read.ok) return read;
    return await csv.previewImport({ userId, workspaceId }, read.data.text, mapping, read.data.encoding === "windows-1252" ? "windows-1252" : undefined, headerRow ?? undefined);
  } catch (e) {
    return failure(e);
  }
}

export async function runImport(_prev: ActionResult<csv.ImportResult> | null, form: FormData): Promise<ActionResult<csv.ImportResult>> {
  const parsed = runImportSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    mapping: form.get("mapping"),
    skip: form.get("skip"),
    seen: form.get("seen"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { workspaceId, mapping, skip, seen } = parsed.data;

  try {
    const { userId } = await requireMembership(workspaceId);
    await limitWrites(userId, "import");
    const sample = sampleFlagSchema.parse(form.get("sample")) === "1";
    if (!sample) await refuseInDemo(workspaceId);
    const text = sample ? ({ ok: true, data: SAMPLE_CSV } as const) : await readFile(form);
    if (!text.ok) return text;
    await limitDay(userId, importSaves(text.data));
    const result = sample ? await importSamples({ userId, workspaceId }, mapping, skip, seen) : await csv.runImport({ userId, workspaceId }, text.data, mapping, skip, seen);
    if (result.ok) {
      revalidatePath(`/${workspaceId}`);
      revalidatePath(`/${workspaceId}/board`);
    }
    return result;
  } catch (e) {
    return failure(e);
  }
}

// "Remove the sample companies": archives what is left of the sample sheet (lib/import-sample-server.ts).
// Any member may, company by company under the same rule as Archive on a company's page.
export async function removeSampleCompanies(workspaceId: string): Promise<ActionResult<{ archived: number; kept: number }>> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  try {
    const member = await requireMembership(parsed.data);
    const result = await archiveSamples(member);
    if (result.ok) {
      revalidatePath(`/${parsed.data}`);
      revalidatePath(`/${parsed.data}/board`);
    }
    return result;
  } catch (e) {
    return failure(e);
  }
}
