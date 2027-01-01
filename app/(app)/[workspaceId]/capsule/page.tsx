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
import { RECAP_MIN_ENTRIES, recapPages, recapReady, replyPct } from "@/components/ledger/capsule/recap-pages";
import { CapsuleStamp } from "@/components/ledger/capsule/stamp";
import { YearMenu } from "@/components/ledger/capsule/year-menu";
import { plural } from "@/components/ledger/capsule/format";
import { Freshness } from "@/components/ledger/freshness";
import { PageHead } from "@/components/ledger/shared";
import { CapsuleEmptyState } from "@/components/ledger/empty-state";
import { isConfigured } from "@/lib/ai/client";
import { isDemoWorkspace } from "@/lib/demo/create";
import { aiUsage, DAILY_ARCHIVE_QUESTIONS_PER_PERSON } from "@/lib/ai/run";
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
  const rate = replyPct(recap);
  const { team } = recap;

  return (
    <div className="lg-page-capsule">
      <Freshness at={renderedAt()} />
      <PageHead title="Time Capsule" sub="Look back on this year and prepare the handoff for next year's board." />

      {recap.empty ? (
        // Nothing logged this year: what the capsule becomes, with cards from the demo club.
        <CapsuleEmptyState workspaceId={workspaceId} yearLabel={recap.year.label} />
      ) : (
        <section className="lg-panel lg-cap-hero" aria-labelledby="cap-hero-h" data-tour="capsule-recap-card">
          <div className="lg-cap-herostamp" aria-hidden="true">
            <CapsuleStamp label={recap.year.label} size={112} />
          </div>
          <div className="lg-cap-herobody">
            <p className="lg-cap-kicker">Board of {recap.year.label}</p>
            <h2 id="cap-hero-h" className="lg-cap-herotitle">
              Your year in Coppice
            </h2>
            <p className="lg-muted">
              {recap.empty
                ? "Nothing is logged yet this year, so there is nothing to look back on. Log outreach and this fills in."
                : !ready
                  ? `Your year fills in as you log. ${plural(team.outreachLogged, "outreach entry", "outreach entries")} so far; the story cards open once the team has logged ${RECAP_MIN_ENTRIES}.`
                  : `${plural(team.outreachLogged, "outreach entry", "outreach entries")} to ${plural(team.companiesContacted, "company", "companies")} this year. A dozen story cards: the busiest month, the replies, the sponsors who said yes and what the next board picks up.`}
            </p>
            {ready && (
              // Only the figures the year has: a 0% or a 0 committed reads as a verdict, not a story.
              <dl className="lg-cap-teaser">
                <div>
                  <dt>{team.companiesContacted === 1 ? "company contacted this year" : "companies contacted this year"}</dt>
                  <dd className="lg-num">{team.companiesContacted.toLocaleString("en-US")}</dd>
                </div>
                {rate !== null && (
                  <div>
                    <dt>replied</dt>
                    <dd className="lg-num">{`${rate}%`}</dd>
                  </div>
                )}
                {team.companiesCommitted > 0 && (
                  <div>
                    <dt>committed</dt>
                    <dd className="lg-num">{team.companiesCommitted.toLocaleString("en-US")}</dd>
                  </div>
                )}
              </dl>
            )}
            <div className="lg-cap-heroact">
              {!ready ? (
                <Link href={`/${workspaceId}`} className={`lg-btn ${owner ? "" : "lg-btn-primary"}`}>
                  Go to the queue
                </Link>
              ) : (
                <RecapReader pages={pages} label={recap.year.label} primary={!owner} />
              )}
            </div>
          </div>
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

      <Disclosure variant="inline" summary="How the capsule is made" className="lg-cap-how">
        <ul className="lg-rules">
          <li>The recap and playbook are counted straight from your outreach log, with no AI.</li>
          <li>Each card starts with facts from your records: stage, outreach, replies, who logged it and the contacts. Its bullets are written by AI from the notes, and each one is kept only if its quote is really in the note.</li>
          <li>Officers see a handoff only after an owner publishes it, and only the cards and bullets the owner approved.</li>
          <li>The capsule never changes a company until an owner presses Apply or Reopen for next year.</li>
        </ul>
      </Disclosure>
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
                  Not needed until the end of your year. When your board is about to step down, this walks you through passing your companies,
                  notes and dates to the next one.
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
              <p className="lg-muted">Nothing has been handed off yet. When an owner publishes a handoff, the approved cards, the playbook and the re-contact calendar appear here.</p>
            )}
          </div>
        </section>
      )}

      {/* With AI off the archive can't be asked, so the card is left out rather than saying so. */}
      {usage.enabled && (
        <section className="lg-panel lg-cap-section" aria-labelledby="ask-h">
          <div className="lg-panel-head">
            <h2 id="ask-h" className="lg-panel-title">
              Ask the Archive
            </h2>
          </div>
          <div className="lg-panel-body">
            {archiveOn ? (
              <ArchiveAsk workspaceId={workspaceId} perDay={DAILY_ARCHIVE_QUESTIONS_PER_PERSON} />
            ) : (
              <p className="lg-hint">Ask the Archive isn&apos;t working right now. Everything else on this page works as usual.</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
