import Link from "next/link";
import { AI_OFF_MESSAGE, AI_OFF_OWNER_MESSAGE } from "@/lib/ai/messages";

// What a page says when AI is off for the workspace. An owner can switch it on, so they get a link
// straight to Settings' AI section; an officer gets the shared sentence that names who can.
// `lead` replaces the first sentence ("AI drafting is off for this workspace.") when a page names
// the feature.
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
        Turn it on in Settings
      </Link>
      .
    </p>
  );
}

// The same choice as plain text, for places that show a sentence without a link.
export function aiOffLine(isOwner: boolean): string {
  return isOwner ? AI_OFF_OWNER_MESSAGE : AI_OFF_MESSAGE;
}
