import type { Metadata } from "next";
import { AskScreen } from "@/components/ledger/ask/ask-screen";
import { AskOffState } from "@/components/ledger/empty-state";
import { TemplateNamesProvider } from "@/components/ledger/log-form";
import { PageHead } from "@/components/ledger/shared";
import { requireMembershipOr404 } from "@/lib/authz";
import { dbToday } from "@/lib/claims";
import { copilotStatus, openThread, STARTER_CHIPS, STARTER_QUICK } from "@/lib/copilot";
import { activeTemplates } from "@/lib/templates";
import "@/components/ledger/ask.css";
import { pageTitle } from "../page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/ask">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Ask Coppice");
}

// Ask Coppice: a question about the pipeline, or about how Coppice works, answered with a sentence,
// editable filter chips, rows read from the workspace by code, and confirm cards for anything it
// proposes. The model sees only the question, the last few questions, the names of the companies
// just shown and the workspace's industry names (lib/copilot/prompt.ts); everything on screen is read
// by code (lib/copilot/). This page loads the person's latest conversation; the rest happens in the
// browser through ./actions.ts. A question from the search palette arrives as ?q= and the screen puts
// it in the question box; the person presses Ask.
// With AI off for the workspace the page says what Ask does, shows it, and who can turn it on
// (components/ledger/empty-state.tsx); the links to it are hidden elsewhere.
export default async function AskPage({ params }: PageProps<"/[workspaceId]/ask">) {
  const { workspaceId } = await params;
  const member = await requireMembershipOr404(workspaceId);
  const status = await copilotStatus(member);

  if (!status.aiOn) {
    return (
      <div className="lg-page-ask">
        <PageHead title="Ask Coppice" sub="Ask about your pipeline or how Coppice works. Answers are read from your workspace." />
        <AskOffState isOwner={member.role === "owner"} workspaceId={workspaceId} />
      </div>
    );
  }

  const [opened, today, templates] = await Promise.all([openThread(member), dbToday(workspaceId), activeTemplates(member)]);
  return (
    <TemplateNamesProvider templates={templates.map(({ id, name, arm }) => ({ id, name, arm }))}>
    <AskScreen
      workspaceId={workspaceId}
      today={today}
      groqConfigured={status.groqConfigured}
      threadId={opened.threadId}
      turns={opened.turns}
      latest={opened.latest}
      starters={STARTER_CHIPS}
      quick={STARTER_QUICK}
    />
    </TemplateNamesProvider>
  );
}
