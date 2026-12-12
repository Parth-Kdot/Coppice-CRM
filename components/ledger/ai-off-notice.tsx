import Link from "next/link";
import { isConfigured } from "@/lib/ai/client";
import { AI_OFF_MESSAGE, AI_OFF_OWNER_MESSAGE, AI_UNAVAILABLE_MESSAGE } from "@/lib/ai/messages";

// What a page says when AI can't be used here. First whether Coppice has AI at all (no key on the
// server): then one plain line for everyone, with no link, since nobody in the workspace can fix it.
// Otherwise the workspace's switch is off: an owner gets a link straight to Settings' AI section,
// an officer the shared sentence that names who can. `lead` replaces the first sentence when a page
// names the feature ("AI drafting is off for this workspace.").
export function AiOffNotice({
  isOwner,
  workspaceId,
  lead = "AI is turned off for this workspace.",
  className = "lg-hint",
  id,
}: {
  isOwner: boolean;
  workspaceId: string;
  lead?: string;
  className?: string;
  id?: string;
}) {
  if (!isConfigured()) {
    return (
      <p className={className} id={id}>
        {AI_UNAVAILABLE_MESSAGE}
      </p>
    );
  }
  if (!isOwner) {
    const officerLine = lead === "AI is turned off for this workspace." ? AI_OFF_MESSAGE : `${lead} An owner can turn it on in Settings.`;
    return (
      <p className={className} id={id}>
        {officerLine}
      </p>
    );
  }
  return (
    <p className={className} id={id}>
      {lead}{" "}
      <Link href={`/${workspaceId}/settings#ai`} className="lg-link">
        Turn AI on in Settings
      </Link>
      .
    </p>
  );
}

// The same choice as plain text, for places that show a sentence without a link.
export function aiOffLine(isOwner: boolean): string {
  if (!isConfigured()) return AI_UNAVAILABLE_MESSAGE;
  return isOwner ? AI_OFF_OWNER_MESSAGE : AI_OFF_MESSAGE;
}
