import Link from "next/link";
import { RAISE_LIMIT } from "@/lib/ai/messages";
import { ErrorLine } from "./shared";

// An AI feature's refusal under its button. When the workspace's credits are used up, "Settings" in
// the sentence is the link that leads to the limit.
export function AiRefusal({ workspaceId, children }: { workspaceId: string; children: string }) {
  if (!children.endsWith(RAISE_LIMIT)) return <ErrorLine>{children}</ErrorLine>;
  return (
    <ErrorLine>
      {children.slice(0, -"Settings.".length)}
      <Link href={`/${workspaceId}/settings#ai`} className="lg-link">
        Settings
      </Link>
      .
    </ErrorLine>
  );
}
