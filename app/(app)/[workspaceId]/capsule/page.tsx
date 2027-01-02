import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Disclosure } from "@/components/ledger/disclosure";
import { ArchiveAsk } from "@/components/ledger/capsule/archive-ask";
import { Handoff } from "@/components/ledger/capsule/handoff";
import { firstStep } from "@/components/ledger/capsule/steps";
import { PlaybookView } from "@/components/ledger/capsule/playbook-view";
import { PublishedCapsule } from "@/components/ledger/capsule/published";
import { RecapReader } from "@/components/ledger/capsule/recap-reader";
import { RECAP_MIN_ENTRIES, recapPages, recapReady } from "@/components/ledger/capsule/recap-pages";
import { HeroDeck } from "@/components/ledger/capsule/hero-deck";
import { YearMenu } from "@/components/ledger/capsule/year-menu";
import { Freshness } from "@/components/ledger/freshness";
import { PageHead } from "@/components/ledger/shared";
import { CapsuleEmptyState } from "@/components/ledger/empty-state";
import { isConfigured } from "@/lib/ai/client";
import { isDemoWorkspace } from "@/lib/demo/create";
import { aiUsage } from "@/lib/ai/run";
import { requireMembershipOr404, type Membership } from "@/lib/authz";
import { currentBoardYear, listMembers, listYears, loadCalendar, loadPlaybook, loadRecap, memberView, ownerView, PAST_YEARS } from "@/lib/capsule";
import { yearLabel } from "@/lib/smart-import/dates";
import { yearAllowed } from "@/lib/capsule/year";
import { dbNow, dbToday } from "@/lib/claims";
import { renderedAt } from "@/lib/rendered-at";
import { capsulePageSchema } from "@/lib/validation";
import { workspaceRow } from "@/lib/workspace-row";
import "@/components/ledger/pages.css";
import "@/components/ledger/stats.css";
import "@/components/ledger/capsule/capsule.css";
import { pageTitle } from "../page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/capsule">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Time Capsule");
}

// The Time Capsule, for every member. It leads with "Your year in Coppice" (code only, a run of
// story cards one press away). Below it, an owner builds the handoff to next year's board as
// six steps, and everyone reads what was published for a board year (read-only, with a year
// switcher) and can ask the archive a question when AI is on. Each part is read by the function
// that decides who may see it (lib/capsule/view.ts), so the page only draws what it is given.

// How long a workspace counts as brand new for the handoff's folded state.
const NEW_WORKSPACE_DAYS = 30;

const unwrap = <T,>(result: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.data;
};

export default async function CapsulePage({ params, searchParams }: PageProps<"/[workspaceId]/capsule">) {
  const { workspaceId } = await params;
  const member = await requireMembershipOr404(workspaceId);
  const owner = member.role === "owner";

  // A repeated URL param (?year=a&year=b) arrives as an array; use the first.
  const raw = await searchParams;
  const { year: requested } = capsulePageSchema.parse({ year: [raw.year].flat()[0] ?? null });

  // The year card is drawn first; the handoff and the rest stream in after it (CapsuleRest), so a
  // big handoff no longer holds the whole page back.
  const current = await currentBoardYear(workspaceId);
  const recap = await loadRecap(member, current);
  const pages = recapPages(recap);
  const ready = recapReady(recap);
  const { team } = recap;

  return (
    <div className="lg-page-capsule">
      <Freshness at={renderedAt()} />
      <PageHead title="Time Capsule" />

      {recap.empty ? (
        // Nothing logged this year: what the capsule becomes, with cards from the demo club.
        <CapsuleEmptyState workspaceId={workspaceId} />
      ) : (
        <section className="lg-panel lg-cap-hero" aria-labelledby="cap-hero-h" data-tour="capsule-recap-card">
          <div className="lg-cap-herobody">
            <p className="lg-cap-kicker">Board of {recap.year.label}</p>
            <h2 id="cap-hero-h" className="lg-cap-herotitle">
              Your year, played back
            </h2>
            <p className="lg-cap-herolead">
              {!ready
                  ? `It opens once your team has logged ${RECAP_MIN_ENTRIES} emails or calls. ${team.outreachLogged} so far.`
                  : "Your biggest month, your best replies and every sponsor who said yes."}
            </p>
            <div className="lg-cap-heroact">
              {!ready ? (
                <Link href={`/${workspaceId}`} className={`lg-btn ${owner ? "" : "lg-btn-primary"}`}>
                  Go to the queue
                </Link>
              ) : (
                <RecapReader pages={pages} label={recap.year.label} primary />
              )}
            </div>
          </div>
          <HeroDeck pages={pages} label={recap.year.label} />
        </section>
      )}

      <Suspense
        fallback={
          <section className="lg-panel lg-cap-section" aria-busy="true">
            <div className="lg-panel-body">
              <p className="lg-muted" role="status">
                Loading the handoff...
              </p>
            </div>
          </section>
        }
      >
        <CapsuleRest member={member} current={current} requested={requested} recapEmpty={recap.empty} />
      </Suspense>

    </div>
  );
}

// Everything under the year card: the handoff (owners), what was published, and Ask the Archive.
// It reads far more than the year card does, so it streams in on its own.
async function CapsuleRest({ member, current, requested, recapEmpty }: { member: Membership; current: number; requested: number | null; recapEmpty: boolean }) {
  const { workspaceId } = member;
  const owner = member.role === "owner";
  const [today, usage, years] = await Promise.all([dbToday(workspaceId), aiUsage(member), listYears(member)]);
  // The try-it workspace answers from a script, so it needs no key.
  const archiveOn = usage.enabled && (isConfigured("groq") || (await isDemoWorkspace(member.workspaceId)));

  // The board year the capsule section shows. An owner may open this year or one of the last few;
  // an officer only a year that was published.
  const year = owner
    ? requested !== null && yearAllowed(requested, current)
      ? requested
      : current
    : (years.find((y) => y.boardYearStart === requested) ?? years[0])?.boardYearStart ?? current;
  const label = yearLabel(year);

  // Each reads on its own, so they run side by side.
  const [view, members, published] = await Promise.all([
    owner ? ownerView(member, year).then(unwrap) : null,
    owner ? listMembers(member).then(unwrap) : [],
    memberView(member, year),
  ]);
  // A brand-new or empty workspace has nothing to hand off for a long while, so the handoff starts
  // folded away (still one press from open) until a handoff exists or the year has outreach and the
  // workspace is past its first month.
  const createdAt = owner && !view ? (await workspaceRow(workspaceId)).createdAt : null;
  const dormant = owner && !view && year === current && (recapEmpty || (createdAt !== null && (await dbNow()).getTime() - createdAt.getTime() < NEW_WORKSPACE_DAYS * 86_400_000));
  const [calendar, playbook] = await Promise.all([
    owner && view && view.counts.approved > 0 ? loadCalendar(member, view.report.id).then(unwrap) : [],
    owner || published ? loadPlaybook(member, year) : null,
  ]);

  const yearOptions = owner
    ? Array.from({ length: PAST_YEARS + 1 }, (_, i) => current - i).map((y) => {
        const found = years.find((r) => r.boardYearStart === y);
        return { year: y, label: yearLabel(y), hint: found ? (found.status === "PUBLISHED" ? "Published" : "Draft") : "Not started" };
      })
    : years.map((y) => ({ year: y.boardYearStart, label: y.label, hint: undefined }));

  // An officer's heading: this board's own handoff isn't something a past board left.
  const onlyThisYear = years.length > 0 && years.every((y) => y.boardYearStart === current);

  const handoff = (
    <Handoff
      key={year}
      workspaceId={workspaceId}
      year={{ start: year, label }}
      view={view}
      members={members}
      calendar={calendar}
      today={today}
      playbook={playbook ? <PlaybookView playbook={playbook} /> : null}
      aiReads={archiveOn}
      initialStep={firstStep(view)}
    />
  );

  return (
    <>
      {owner && (
        <section id="handoff" className="lg-panel lg-cap-section" aria-labelledby="handoff-h">
          <div className="lg-panel-head">
            <h2 id="handoff-h" className="lg-panel-title">
              Hand off to next year&apos;s board
            </h2>
            <YearMenu workspaceId={workspaceId} value={year} options={yearOptions} />
          </div>
          <div className="lg-panel-body">
            <p className="lg-hint lg-cap-board">
              Board of {label}. {view ? (view.report.status === "PUBLISHED" ? "Published." : "Draft, only owners see it.") : "Not started."}
            </p>
            {dormant ? (
              // Nothing to hand off yet: the six steps wait behind one line instead of filling the page.
              <>
                <p className="lg-muted lg-cap-dormant">
                  When your board steps down, this passes your companies, notes and dates to the next one.
                </p>
                <Disclosure variant="inline" summary="Look at the six steps now" className="lg-cap-dormant-open">
                  {handoff}
                </Disclosure>
              </>
            ) : (
              handoff
            )}
          </div>
        </section>
      )}

      {(published || !owner) && (
        <section id="published" className="lg-panel lg-cap-section" aria-labelledby="published-h">
          <div className="lg-panel-head">
            <h2 id="published-h" className="lg-panel-title">
              {owner ? `What officers see, board of ${label}` : onlyThisYear ? `From the board of ${label}` : "Handoffs"}
            </h2>
            {!owner && yearOptions.length > 1 && <YearMenu workspaceId={workspaceId} value={year} options={yearOptions} />}
          </div>
          <div className="lg-panel-body">
            {published ? (
              <PublishedCapsule workspaceId={workspaceId} view={published} playbook={playbook} />
            ) : (
              <p className="lg-muted">Nothing has been handed off yet.</p>
            )}
          </div>
        </section>
      )}

      {/* With AI off the archive can't be asked, so the card is left out rather than saying so. */}
      {usage.enabled && (
        <section className="lg-panel lg-cap-section" aria-labelledby="ask-h">
          <div className="lg-panel-head">
            <h2 id="ask-h" className="lg-panel-title">
              Ask past boards
            </h2>
          </div>
          <div className="lg-panel-body">
            {archiveOn ? (
              <ArchiveAsk workspaceId={workspaceId} />
            ) : (
              <p className="lg-hint">This isn&apos;t working right now. Everything else on this page works as usual.</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
