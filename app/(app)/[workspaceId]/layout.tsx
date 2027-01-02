import type { Metadata } from "next";
import { Suspense } from "react";
import { boardYear } from "@/components/ledger/board-year";
import { NavProgress } from "@/components/ledger/nav-progress";
import { WorkspaceShell } from "@/components/ledger/shell";
import { RestoredNote } from "@/components/ledger/restored-note";
import { TourGate } from "@/components/ledger/tour-gate";
import { TimeZoneProvider } from "@/components/ledger/time-zone";
import { TourMenuItems } from "@/components/ledger/user-menu";
import { isConfigured } from "@/lib/ai/client";
import { roleLabel } from "@/lib/authz";
import { DemoProvider } from "@/components/ledger/demo-note";
import { DEMO_TTL_MS, isDemoWorkspace } from "@/lib/demo/create";
import { features } from "@/lib/features";
import { onlySamples, samplesRemoved } from "@/lib/import-sample-server";
import { basicsDoneElsewhere, complete, getProgress } from "@/lib/onboarding";
import { basicsPending } from "@/lib/onboarding-steps";
import { loadWorkspace, signedInMember } from "./load-workspace";

// The frame around every page of a workspace: spine, header with the workspace switcher and the
// search, and the page. loadWorkspace reads who is signed in and checks they belong here (a
// stranger gets the same 404 as a workspace that does not exist); it is cached for the request,
// so the queue page reuses the same clock and counts instead of reading them again.
//
// The onboarding tours: the person's progress is read here, after the membership check. TourGate goes in the shell's overlay
// slot and loads the tour only when the basics are due or a tour is asked for; the account menu
// gets "Replay the intro tour" and "AI tour". Someone who finished the basics in another of their
// workspaces is treated as having finished them here too, and that is saved here on the first
// visit (an officer there who is an owner here sees only the invite card).
export async function generateMetadata({ params }: LayoutProps<"/[workspaceId]">): Promise<Metadata> {
  const { workspaceId } = await params;
  const { workspace } = await loadWorkspace(workspaceId);
  return { title: workspace.name };
}

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/[workspaceId]">) {
  const { workspaceId } = await params;
  const { membership } = await signedInMember(workspaceId);
  const [{ user, workspace, workspaces, counts, now }, progress] = await Promise.all([loadWorkspace(workspaceId), getProgress(membership)]);
  const elsewhere =
    progress?.basicsDoneAt || !basicsPending(progress, membership.role)
      ? null
      : await basicsDoneElsewhere(
          user.id,
          workspaces.map((w) => w.id).filter((id) => id !== workspaceId),
        );
  // Written down here once, so the other workspaces are only ever asked on the first visit.
  if (elsewhere) await complete(membership, "basics", elsewhere);
  const basicsDone = !!progress?.basicsDoneAt || elsewhere !== null;
  const basicsRole = progress?.basicsDoneAt ? progress.basicsRole : (elsewhere ?? progress?.basicsRole ?? null);
  // The owner's feature switches (lib/features.ts), read here on the server for the client shell.
  const flags = features();
  // One of the try-it copies: a strip over every page says so, and the tour's first card explains it.
  const demo = await isDemoWorkspace(workspaceId);
  // The demo's AI answers from a script, so it needs no key.
  const aiReady = demo || isConfigured();
  const demoMinutes = Math.round(DEMO_TTL_MS / 60_000);
  const demoLifetime = demoMinutes % 60 === 0 ? `${demoMinutes / 60} hours` : `${demoMinutes} minutes`;
  // Only asked while the intro tour is due: its last card then points an owner at their own list.
  const tourDue = basicsPending(basicsDone ? { basicsDoneAt: true, basicsRole } : progress, membership.role);
  const samplesOnly = tourDue && !demo && membership.role === "owner" && counts.companies > 0 && (await onlySamples(membership));
  const hadSamples = counts.companies === 0 && (await samplesRemoved(membership));

  return (
    <TimeZoneProvider timeZone={workspace.timeZone}>
    <WorkspaceShell
      workspaceId={workspaceId}
      workspaceName={workspace.name}
      workspaces={workspaces}
      volume={boardYear(now, workspace.timeZone).long}
      demo={demo}
      askOn={workspace.aiEnabled}
      scoutOn={flags.SHOW_PROSPECT_SCOUT}
      isOwner={membership.role === "owner"}
      me={{ name: user.name, email: user.email, roleLabel: roleLabel(membership.role), claimWindowDays: workspace.claimWindowDays }}
      // The AI tour is recommended only while AI works here; with it off, most cards would be about
      // features nobody can use yet.
      accountItems={<TourMenuItems aiOn={aiReady && workspace.aiEnabled} aiRecommended={!progress?.aiDoneAt && aiReady && workspace.aiEnabled} />}
      overlay={
        // useSearchParams inside (the ?tour= request, and the address the page-change bar watches);
        // the boundary keeps the rest of the page static-safe.
        <Suspense fallback={null}>
          <NavProgress />
          <TourGate
            pending={tourDue}
            samplesOnly={samplesOnly}
            hadSamples={hadSamples}
            workspaceId={workspaceId}
            workspaceName={workspace.name}
            demoLifetime={demo ? demoLifetime : undefined}
            role={membership.role}
            empty={counts.companies === 0}
            aiConfigured={aiReady}
            aiOn={workspace.aiEnabled}
            mcpOn={workspace.mcpEnabled}
            researchOn={flags.SHOW_RESEARCH_BRIEF}
            claimWindowDays={workspace.claimWindowDays}
            progress={{
              basicsStep: progress?.basicsStep ?? 0,
              basicsDone,
              basicsRole,
              basicsHidden: !!progress?.basicsHiddenAt,
              aiStep: progress?.aiStep ?? 0,
              aiDone: !!progress?.aiDoneAt,
              aiDismissed: !!progress?.aiDismissedAt,
            }}
          />
        </Suspense>
      }
    >
      <RestoredNote name={workspace.name} />
      <DemoProvider demo={demo}>{children}</DemoProvider>
    </WorkspaceShell>
    </TimeZoneProvider>
  );
}
