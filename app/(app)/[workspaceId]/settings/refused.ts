import { revalidatePath } from "next/cache";
import { failure } from "@/lib/action-failure";
import { NOW_OFFICER, OWNERS_ONLY } from "@/lib/messages";

// A refused settings change. When it is refused because the person is no longer an owner (the role was
// changed while the page was open), the page is drawn again as the officer's, and the sentence says why.
// The form is gone by then, so the forms write it as a margin note.
export function refused(e: unknown, action: string, workspaceId: string) {
  const result = failure(e, action);
  if (result.error !== OWNERS_ONLY.error) return result;
  revalidatePath(`/${workspaceId}`, "layout");
  return { ok: false, error: NOW_OFFICER } as const;
}
