"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { deleteAccount as deleteAccountRow } from "@/lib/account";
import { failure } from "@/lib/action-failure";
import { auth } from "@/lib/auth";
import { requireUser } from "@/lib/authz";
import { deleteAccountSchema, type ActionResult } from "@/lib/validation";

// "Delete my account", on Settings and on the workspace list. It belongs to the person and not to a
// workspace, so it starts with requireUser.
export async function deleteAccount(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = deleteAccountSchema.safeParse({ confirm: form.get("confirm") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  try {
    await deleteAccountRow(user);
    // The sessions are already gone; this clears this browser's cookies.
    await auth.api.signOut({ headers: await headers() });
  } catch (e) {
    return failure(e, "deleteAccount");
  }
  redirect("/signin?deleted=1");
}
