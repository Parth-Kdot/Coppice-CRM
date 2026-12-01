import type { Metadata } from "next";
import Link from "next/link";
import { ProspectsScreen } from "@/components/ledger/prospects";
import { PageHead } from "@/components/ledger/shared";
import { AI_OFF_MESSAGE, aiUsage, DAILY_SCOUT_RUNS_PER_PERSON } from "@/lib/ai/run";
import { requireMembershipOr404 } from "@/lib/authz";
import { listProspects, scoutRunsToday } from "@/lib/research/prospects";
import { listSources } from "@/lib/research/sources";
import { pageTitle } from "../page-title";
import { setProspectAside, startScout } from "./actions";
import "@/components/ledger/company.css";

// A run reads up to four pages and makes one AI call, well inside this.
export const maxDuration = 240;

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/prospects">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Find prospects");
}

const SUB = "New companies named on pages an owner approved for Prospect Scout, each with the line that names it.";

// Find prospects (Prospect Scout). Owners run it on up to four Scout pages; every member sees the
// suggestions and adds one as a company (through the normal Add form) or sets it aside. With AI off
// the page says so and nothing else, and the links to it are hidden.
export default async function ProspectsPage({ params }: PageProps<"/[workspaceId]/prospects">) {
  const { workspaceId } = await params;
  const member = await requireMembershipOr404(workspaceId);
  const usage = await aiUsage(member);

  if (!usage.enabled) {
    return (
      <div className="lg-page-prospects">
        <PageHead title="Find prospects" sub={SUB} />
        <p className="lg-draftoff">
          {AI_OFF_MESSAGE}
          {member.role === "owner" && (
            <>
              {" "}
              <Link href={`/${workspaceId}/settings`} className="lg-link">
                Open Settings
              </Link>
            </>
          )}
        </p>
      </div>
    );
  }

  const isOwner = member.role === "owner";
  const [list, sources, runsToday] = await Promise.all([listProspects(member), isOwner ? listSources(member) : Promise.resolve([]), isOwner ? scoutRunsToday(member) : Promise.resolve(0)]);
  const scoutPages = sources.flatMap((s) => (s.scoutLane ? [{ id: s.id, label: s.label, lane: s.scoutLane, url: s.url }] : []));

  return (
    <div className="lg-page-prospects">
      <PageHead title="Find prospects" count={list.prospects.length} sub={SUB} />
      <ProspectsScreen
        workspaceId={workspaceId}
        isOwner={isOwner}
        scoutPages={scoutPages}
        runsLeft={Math.max(0, DAILY_SCOUT_RUNS_PER_PERSON - runsToday)}
        callsLeft={usage.limit - usage.used}
        prospects={list.prospects}
        setAside={list.setAside}
        latest={list.latest}
        actions={{ start: startScout, aside: setProspectAside }}
      />
    </div>
  );
}
