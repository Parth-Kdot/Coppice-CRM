import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import { Disclosure } from "@/components/ledger/disclosure";
import { Freshness } from "@/components/ledger/freshness";
import { HoverLink } from "@/components/ledger/hover-link";
import { FirstRun } from "@/components/ledger/first-run";
import { SetupStrip } from "@/components/ledger/setup-strip";
import { RemoveSamples } from "@/components/importer/remove-samples";
import { isConfigured } from "@/lib/ai/client";
import { liveSampleCompanies, samplesRemoved } from "@/lib/import-sample-server";
import { getProgress } from "@/lib/onboarding";
import { hasInvited, setupLeft } from "@/lib/setup";
import { toRole } from "@/lib/roles";
import { SampleTag } from "@/components/ledger/sample-tag";
import { SETUP_COOKIE, setupHidden, SETUP_DONE_DAYS } from "@/lib/setup-steps";
import { removeSampleCompanies } from "./import/actions";
import { PlusIcon, StageGlyph } from "@/components/ledger/icons";
import { TemplateNamesProvider } from "@/components/ledger/log-form";
import { Ribbon } from "@/components/ledger/marks";
import { OverflowMenu } from "@/components/ledger/overflow-menu";
import { FreshLeads, HeldByOthers, NeedsOwner, QueueProvider, QueueRow, type QueueRowData, type RowVariant } from "@/components/ledger/queue-row";
import { Empty, PageHead } from "@/components/ledger/shared";
import { MoreLink, ShowMore } from "@/components/ledger/show-more";
import { WeeklyBrief } from "@/components/ledger/weekly-brief";
import { claimState, dbToday } from "@/lib/claims";
import { isFeatureOn } from "@/lib/features";
import { renderedAt } from "@/lib/rendered-at";
import { datesIn, formatYmd } from "@/lib/dates";
import { withTenant } from "@/lib/db";
import { companiesInOpenPairs } from "@/lib/company-pairs";
import { clampUpto, getQueueHome, QUEUE_STEP, type NotDueRow, type QueueGroup, type QueueRow as QueueRecord } from "@/lib/queue";
import { queueFiltersSchema, queueQuery } from "@/lib/validation";
import { STAGE_LABELS } from "@/lib/stages";
import { activeTemplates } from "@/lib/templates";
import { readWeeklyBrief } from "@/lib/weekly-brief";
import { BRIEF_COOKIE, briefOpen, briefWanted, isOpenByDefault, weekStartOf } from "@/lib/weekly-brief/week";
import { loadWorkspace, signedInMember } from "./load-workspace";
import { pageTitle } from "./page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Queue");
}

// Rows each group shows before "Show all". A group only one or two rows longer than that is shown
// whole, so nobody presses "Show all 11" to see one more row.
const FIRST = 10;
const FIRST_SLACK = 2;

// The Monday brief, read while the queue is already on screen.
async function Brief({ workspaceId, clock, defaultOpen }: { workspaceId: string; clock: { now: Date; today: string }; defaultOpen: boolean }) {
  const { membership } = await signedInMember(workspaceId);
  const brief = await readWeeklyBrief(membership, clock);
  return brief && <WeeklyBrief workspaceId={workspaceId} initial={brief} defaultOpen={defaultOpen} />;
}

// Holds the brief's place, open or closed as it will be, so the list below doesn't jump when it arrives.
function BriefPlaceholder({ today, open }: { today: string; open: boolean }) {
  return (
    <Disclosure summary="Monday brief" count={`Week of ${formatYmd(weekStartOf(today))}`} defaultOpen={open} className="lg-wbrief">
      <p className="lg-wbrief-wait lg-muted" role="status">
        Counting the week...
      </p>
    </Disclosure>
  );
}

// Workspace home: the follow-up queue. Due companies in groups, so a newcomer sees at once what is
// theirs to do: Yours (due, held by you), Up for grabs (due, nobody holds them), then two collapsed
// lists, Held by others and Fresh leads. Each group shows 10, then the rest of the 50 it loaded,
// then "Show 50 more" (?upto=) up to 200. A workspace with no companies gets the first-run panel.
// The clock, the membership and the company count come from the layout's cached loadWorkspace.
export default async function QueuePage({ params, searchParams }: PageProps<"/[workspaceId]">) {
  const { workspaceId } = await params;
  const { membership, workspace, counts, now } = await loadWorkspace(workspaceId);
  const base = `/${workspaceId}`;

  if (counts.companies === 0) {
    const owner = membership.role === "owner";
    // The invite step ticks once someone else is in, or an invitation is waiting. Only asked for an owner.
    const invited = owner && (await hasInvited(workspaceId, now));
    const hadSamples = await samplesRemoved(membership);
    // The tour is offered until it has been taken.
    const toured = Boolean((await getProgress(membership))?.basicsDoneAt);
    return (
      <div className="lg-queue">
        <Freshness at={renderedAt()} />
        <FirstRun workspaceId={workspaceId} owner={owner} invited={invited} toured={toured} hadSamples={hadSamples} ai={!isConfigured() ? "unavailable" : workspace.aiEnabled ? "on" : "off"} />
      </div>
    );
  }

  const raw = await searchParams;
  const first = (key: string) => [raw[key]].flat()[0] ?? null;
  // mine / never / all are still read so old links load; only `never` means something now (it opens Fresh leads).
  const filters = queueFiltersSchema.parse({ mine: first("mine"), never: first("never"), all: first("all"), upto: first("upto") });
  const upto = clampUpto(filters.upto);
  const { day, dayMaybeYear, daysBetween } = datesIn(workspace.timeZone);

  // `today` is for the rows' own log form ("Log outreach" opens it under the row); fetched alongside.
  // Each has its own transaction, so they run side by side.
  // An owner's setup steps stay above the queue until they are done or hidden; they need to know which
  // companies are samples first.
  const owner = membership.role === "owner";
  const showSetup = owner && !setupHidden((await cookies()).get(SETUP_COOKIE)?.value, workspaceId);
  const samplesRead = liveSampleCompanies(membership);
  const [home, today, duplicates, sampleRows, logged, templates, setup] = await Promise.all([
    getQueueHome(membership, { upto, now }),
    dbToday(workspaceId),
    companiesInOpenPairs(membership),
    samplesRead,
    // Only a workspace under a week old needs to be asked whether anything is logged yet (briefWanted).
    briefWanted({ createdAt: workspace.createdAt, now, hasOutreach: false }) || withTenant(membership, async (tx) => (await tx.outreach.findFirst({ where: { workspaceId }, select: { id: true } })) !== null),
    // For the rows' log form: which template the email came from. The names only, not every text.
    activeTemplates(membership).then((all) => all.map(({ id, name, arm }) => ({ id, name, arm }))),
    showSetup ? samplesRead.then((rows) => setupLeft(membership, rows.map((c) => c.id), now)) : null,
  ]);
  // The Monday brief: with AI off, only the week counted by code. Reads what is stored and makes no
  // AI call; the card's browser side asks for a write after the page is on screen.
  // A brand-new workspace (under a week old, nothing logged yet) has no week to sum up, so no card.
  // Its numbers take a dozen counts, so the card streams in after the list: the queue never waits for it.
  const wanted = briefWanted({ createdAt: workspace.createdAt, now, hasOutreach: logged });
  // Decided here, before the page is drawn, so the card never opens or shuts after load.
  const briefStartsOpen = wanted
    ? briefOpen({
        choice: (await cookies()).get(BRIEF_COOKIE)?.value,
        owner: membership.role === "owner",
        phone: /Mobi|Android|iPhone|iPad/i.test((await headers()).get("user-agent") ?? ""),
        openByDefault: isOpenByDefault(today),
      })
    : false;
  // The heading counts what this person can act on. A company someone else holds is theirs to follow
  // up, so it only gets a mention when nothing else is due.
  const mineOrFree = home.yours.count + home.grabs.count;
  const total = mineOrFree + home.heldByOthers.count;
  const sampleIds = sampleRows.map((c) => c.id);
  const sampleSet = new Set(sampleIds);
  const samples = sampleIds.length;
  const young = now.getTime() - workspace.createdAt.getTime() < SETUP_DONE_DAYS * 86_400_000;
  const waiting = setup?.waiting ? { email: setup.waiting.email, role: toRole(setup.waiting.role ?? "member"), until: day(setup.waiting.expiresAt) } : null;
  const windowDays = workspace.claimWindowDays;
  const drawnAt = renderedAt();

  const toRow = (row: QueueRecord): QueueRowData => ({
    id: row.id,
    name: row.name,
    days: row.nextFollowUpAt ? daysBetween(row.nextFollowUpAt, now) : null,
    dueOn: row.nextFollowUpAt ? dayMaybeYear(row.nextFollowUpAt, now) : null,
    note: row.lastNote,
    duplicate: duplicates.has(row.id),
    sample: sampleSet.has(row.id),
    claim: {
      state: claimState(row, now, membership.userId),
      holderName: row.claimedBy?.name ?? null,
      until: row.claimExpiresAt ? day(row.claimExpiresAt) : null,
    },
  });

  // A company nobody holds: its stage and when it comes due stand where a fresh lead has its industry.
  const toNeedsOwner = (row: NotDueRow): QueueRowData => ({
    id: row.id,
    name: row.name,
    days: null,
    dueOn: null,
    note: null,
    industry: STAGE_LABELS[row.stage],
    noteLine: row.nextFollowUpAt ? `Due ${dayMaybeYear(row.nextFollowUpAt, now)}` : "No follow-up date",
    duplicate: duplicates.has(row.id),
    sample: sampleSet.has(row.id),
    claim: { state: "free", holderName: null, until: null },
  });

  const moreHref = `${base}${queueQuery({ mine: false, never: false, all: null, upto: Math.min(upto + QUEUE_STEP, 200) })}`;
  const group = (g: QueueGroup, variant: RowVariant, label: string) => {
    const first = g.rows.length <= FIRST + FIRST_SLACK ? g.rows.length : FIRST;
    const hidden = g.rows.length - first;
    return (
      <ShowMore
        as="ul"
        listClassName="lg-qlist"
        listLabel={label}
        initial={first}
        label="follow-ups"
        moreText={g.count > g.rows.length ? `Show ${hidden} more` : undefined}
        after={<MoreLink href={moreHref} shown={g.rows.length} total={g.count} step={QUEUE_STEP} cap={200} />}
      >
        {g.rows.map((row) => (
          <QueueRow key={row.id} workspaceId={workspaceId} row={toRow(row)} variant={variant} windowDays={windowDays} />
        ))}
      </ShowMore>
    );
  };

  // The companies you hold that aren't due yet, listed right under Yours (the latest claim first),
  // so a company you just claimed is easy to find. Five at most, then a link to the board.
  const notDueLine =
    home.yoursNotDue > 0 ? (
      <div className="lg-qlater">
        <p className="lg-qlater-h" id="yours-later">
          Not due yet <span className="lg-qgroup-n">{home.yoursNotDue.toLocaleString("en-US")}</span>
        </p>
        <ul className="lg-qlater-list" aria-labelledby="yours-later">
          {home.yoursNotDueRows.map((row) => (
            <li key={row.id}>
              <HoverLink href={`${base}/companies/${row.id}${row.nextFollowUpAt ? "" : "#follow-up"}`} className="lg-qlater-row" data-later-id={row.id}>
                <span className="lg-qlater-name">
                  {row.name}
                  {sampleSet.has(row.id) && <SampleTag />}
                </span>
                <span className="lg-qlater-stage">
                  <StageGlyph stage={row.stage} size={14} aria-hidden="true" />
                  {STAGE_LABELS[row.stage]}
                </span>
                <span className="lg-qlater-due" data-none={row.nextFollowUpAt ? undefined : ""}>{row.nextFollowUpAt ? `Due ${dayMaybeYear(row.nextFollowUpAt, now)}` : "Set a follow-up"}</span>
              </HoverLink>
            </li>
          ))}
        </ul>
        <p className="lg-muted lg-qhint">
          <HoverLink href={`${base}/board`} className="lg-link">
            {home.yoursNotDue > home.yoursNotDueRows.length ? `See all ${home.yoursNotDue.toLocaleString("en-US")} on the board` : home.yoursNotDue === 1 ? "See it on the board" : "See them on the board"}
          </HoverLink>
        </p>
      </div>
    ) : null;

  return (
    <QueueProvider today={today}>
    <TemplateNamesProvider templates={templates}>
      <Freshness at={drawnAt} watch={home.stamp === null ? undefined : { workspaceId, stamp: home.stamp }} />
      <div className="lg-queue">
        <PageHead
          title="Queue"
          count={mineOrFree > 0 ? mineOrFree : undefined}
          countLabel="due"
          countTitle={`${mineOrFree.toLocaleString("en-US")} ${mineOrFree === 1 ? "follow-up is" : "follow-ups are"} due today or overdue, yours or up for grabs`}
        >
          {/* The same choices as the phone tab bar's Add sheet (components/ledger/shell.tsx), so at phone
              widths, where that bar shows (760 px and under), this button is hidden. */}
          <div className="max-[761px]:hidden">
            <OverflowMenu
              label="Add companies"
              buttonText="Add"
              icon={<PlusIcon size={16} />}
              caret
              align="right"
              data-tour="add-menu"
              items={[
                { key: "new", label: "Add a company", href: `${base}/companies/new` },
                { key: "import", label: "Import a spreadsheet", href: `${base}/import` },
                ...(workspace.aiEnabled && isFeatureOn("SHOW_PROSPECT_SCOUT") ? [{ key: "prospects", label: "Find prospects", href: `${base}/prospects` }] : []),
              ]}
            />
          </div>
        </PageHead>

        {wanted && (
          <Suspense fallback={<BriefPlaceholder today={today} open={briefStartsOpen} />}>
            <Brief workspaceId={workspaceId} clock={{ now, today }} defaultOpen={briefStartsOpen} />
          </Suspense>
        )}

        {showSetup && (setup || young) && (
          <SetupStrip workspaceId={workspaceId} workspaceName={workspace.name} steps={setup?.steps ?? null} samples={samples} waiting={waiting} removeSamples={removeSampleCompanies} />
        )}

        {/* Still trying it with the sample sheet (first-run.tsx): one line saying so, and the owner's way
            out, unless the setup steps above already offer it. */}
        {samples > 0 && !setup?.steps.some((s) => s.key === "samples") && (
          <div className="lg-qsamples" role="note">
            {owner ? (
              <>
                <p>
                  {samples === 1 ? "1 sample company is" : `${samples.toLocaleString("en-US")} sample companies are`} on your board: made up, to try things on.
                  Remove {samples === 1 ? "it" : "them"} when your own list is in.
                </p>
                <RemoveSamples workspaceId={workspaceId} remove={removeSampleCompanies} count={samples} />
              </>
            ) : (
              <p>
                {samples === 1 ? "1 company here is" : `${samples.toLocaleString("en-US")} companies here are`} made up, left from setup and marked Sample. Skip{" "}
                {samples === 1 ? "it" : "them"}: an owner can remove {samples === 1 ? "it" : "them"}.
              </p>
            )}
          </div>
        )}

        {/* Nothing due: with fresh leads waiting (a sheet just imported, say) that is where to start,
            so they open below; "All caught up" is only said when there is nothing left to pick. */}
        {total === 0 && (
          <Empty kind="queue-due">
            <p className="lg-empty-title">{home.freshCount > 0 || home.upcoming.count > 0 || home.yoursNotDue > 0 ? "Nothing due today." : "All caught up."}</p>
            {home.upcoming.count > 0 && home.upcoming.first && (
              <p>
                {home.upcoming.count === 1 ? "1 follow-up comes" : `${home.upcoming.count.toLocaleString("en-US")} follow-ups come`} back starting{" "}
                {dayMaybeYear(home.upcoming.first, now)}.{" "}
                <HoverLink href={`${base}/board`} className="lg-link">
                  See them on the board
                </HoverLink>
              </p>
            )}
            {home.freshCount > 0 ? (
              <p>
                {home.yoursNotDue > 0 ? "Meanwhile, pick up another " : "Start with a "}
                <a href="#fresh" className="lg-link">
                  fresh lead
                </a>{" "}
                below: claim it, email them, and log it.
              </p>
            ) : home.upcoming.count === 0 ? (
              <p>Log outreach with a follow-up date and it comes back here when it&apos;s due.</p>
            ) : null}
          </Empty>
        )}

        {total > 0 && mineOrFree === 0 && (
          <p className="lg-muted lg-qothers">
            Nothing is due for you today. {home.heldByOthers.count === 1 ? "1 follow-up is" : `${home.heldByOthers.count.toLocaleString("en-US")} follow-ups are`} due on companies
            claimed by others, listed below.
          </p>
        )}

        <div className="lg-qtable" data-tour="queue-list">
          {(home.yours.count > 0 || home.yoursNotDue > 0) && (
            <section id="yours" className="lg-qgroup" aria-labelledby="yours-title" tabIndex={-1}>
              <h2 id="yours-title" className="lg-qgroup-title">
                {/* Your place in the book: the gilt ribbon hangs from the Yours rule. */}
                <Ribbon size="md" className="lg-qribbon" />
                Yours {home.yours.count > 0 && <span className="lg-qgroup-n">{home.yours.count.toLocaleString("en-US")}</span>}
              </h2>
              {home.yours.count > 0 && group(home.yours, "yours", "Yours")}
              {notDueLine}
            </section>
          )}
          {home.grabs.count > 0 && (
            <section id="grabs" className="lg-qgroup" aria-labelledby="grabs-title">
              <h2 id="grabs-title" className="lg-qgroup-title">
                Up for grabs <span className="lg-qgroup-n">{home.grabs.count.toLocaleString("en-US")}</span>
              </h2>
              {group(home.grabs, "grabs", "Up for grabs")}
            </section>
          )}
          {home.needsOwner > 0 && (
            <section id="needs-owner" className="lg-qgroup" aria-labelledby="needs-owner-title">
              <h2 id="needs-owner-title" className="lg-qgroup-title">
                Needs an owner <span className="lg-qgroup-n">{home.needsOwner.toLocaleString("en-US")}</span>
              </h2>
              <p className="lg-muted lg-qhint">
                Nobody holds {home.needsOwner === 1 ? "it" : "them"} now. {home.needsOwnerRows.some((r) => r.stage === "CONTACTED") ? "They answered, or whoever wrote to them has left the workspace." : "They answered."} Claim one to keep
                the conversation going.
              </p>
              <NeedsOwner workspaceId={workspaceId} rows={home.needsOwnerRows.map(toNeedsOwner)} windowDays={windowDays} />
              {home.needsOwner > home.needsOwnerRows.length && (
                <p className="lg-muted lg-qhint">
                  <HoverLink href={`${base}/board`} className="lg-link">
                    See all {home.needsOwner.toLocaleString("en-US")} on the board
                  </HoverLink>
                </p>
              )}
            </section>
          )}
        </div>

        {home.heldByOthers.count > 0 && (
          <HeldByOthers count={home.heldByOthers.count} ids={home.heldByOthers.rows.map((r) => r.id)}>
            <ul className="lg-qlist" aria-label="Claimed by others">
              {home.heldByOthers.rows.map((row) => (
                <QueueRow key={row.id} workspaceId={workspaceId} row={toRow(row)} variant="held" />
              ))}
            </ul>
            {home.heldByOthers.count > home.heldByOthers.rows.length && (
              <p className="lg-morelink lg-muted">
                Showing {home.heldByOthers.rows.length} of {home.heldByOthers.count.toLocaleString("en-US")}.{" "}
                <HoverLink href={`${base}/board`} className="lg-link">
                  See the board
                </HoverLink>
              </p>
            )}
          </HeldByOthers>
        )}

        {home.freshCount > 0 && <FreshLeads workspaceId={workspaceId} count={home.freshCount} drawnAt={drawnAt} defaultOpen={filters.never || total === 0} windowDays={windowDays} />}
      </div>
    </TemplateNamesProvider>
    </QueueProvider>
  );
}
