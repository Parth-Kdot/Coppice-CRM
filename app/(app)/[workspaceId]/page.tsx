import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { FirstRun } from "@/components/ledger/first-run";
import { SetupStrip } from "@/components/ledger/setup-strip";
import { RemoveSamples } from "@/components/importer/remove-samples";
import { isConfigured } from "@/lib/ai/client";
import { liveSampleCompanies } from "@/lib/import-sample-server";
import { getProgress } from "@/lib/onboarding";
import { hasInvited, setupLeft } from "@/lib/setup";
import { SETUP_COOKIE, setupHidden } from "@/lib/setup-steps";
import { removeSampleCompanies } from "./import/actions";
import { PlusIcon, StageGlyph } from "@/components/ledger/icons";
import { Ribbon } from "@/components/ledger/marks";
import { OverflowMenu } from "@/components/ledger/overflow-menu";
import { FreshLeads, HeldByOthers, QueueProvider, QueueRow, type QueueRowData, type RowVariant } from "@/components/ledger/queue-row";
import { Empty, PageHead } from "@/components/ledger/shared";
import { MoreLink, ShowMore } from "@/components/ledger/show-more";
import { WeeklyBrief } from "@/components/ledger/weekly-brief";
import { claimState, dbToday } from "@/lib/claims";
import { isFeatureOn } from "@/lib/features";
import { daysBetween, day } from "@/lib/dates";
import { prisma, withTenant } from "@/lib/db";
import { companiesInOpenPairs } from "@/lib/company-pairs";
import { clampUpto, getQueueHome, QUEUE_STEP, type QueueGroup, type QueueRow as QueueRecord } from "@/lib/queue";
import { queueFiltersSchema, queueQuery } from "@/lib/validation";
import { STAGE_LABELS } from "@/lib/stages";
import { readWeeklyBrief } from "@/lib/weekly-brief";
import { BRIEF_COOKIE, briefOpen, briefWanted } from "@/lib/weekly-brief/week";
import { loadWorkspace } from "./load-workspace";
import { pageTitle } from "./page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Queue");
}

// Rows each group shows before "Show all". A group only one or two rows longer than that is shown
// whole, so nobody presses "Show all 11" to see one more row.
const FIRST = 10;
const FIRST_SLACK = 2;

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
    // The tour is offered until it has been taken.
    const toured = Boolean((await getProgress(membership))?.basicsDoneAt);
    return (
      <div className="lg-queue">
        <FirstRun workspaceId={workspaceId} owner={owner} invited={invited} toured={toured} ai={!isConfigured() ? "unavailable" : workspace.aiEnabled ? "on" : "off"} />
      </div>
    );
  }

  const raw = await searchParams;
  const first = (key: string) => [raw[key]].flat()[0] ?? null;
  // mine / never / all are still read so old links load; only `never` means something now (it opens Fresh leads).
  const filters = queueFiltersSchema.parse({ mine: first("mine"), never: first("never"), all: first("all"), upto: first("upto") });
  const upto = clampUpto(filters.upto);

  // `today` is for the rows' own log form ("Log outreach" opens it under the row); fetched alongside.
  const [home, today, duplicates] = await Promise.all([getQueueHome(membership, { upto, now }), dbToday(), companiesInOpenPairs(membership)]);
  // The Monday brief: with AI off, only the week counted by code. Reads what is stored and makes no
  // AI call; the card's browser side asks for a write after the page is on screen.
  // A brand-new workspace (under a week old, nothing logged yet) has no week to sum up, so no card.
  const wanted = briefWanted({
    createdAt: (await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { createdAt: true } })).createdAt,
    now,
    hasOutreach: (await withTenant(membership, (tx) => tx.outreach.findFirst({ where: { workspaceId }, select: { id: true } }))) !== null,
  });
  const brief = wanted ? await readWeeklyBrief(membership, { now, today }) : null;
  // Decided here, before the page is drawn, so the card never opens or shuts after load.
  const briefStartsOpen = brief
    ? briefOpen({
        choice: (await cookies()).get(BRIEF_COOKIE)?.value,
        owner: membership.role === "owner",
        phone: /Mobi|Android|iPhone|iPad/i.test((await headers()).get("user-agent") ?? ""),
        openByDefault: brief.openByDefault,
      })
    : false;
  const total = home.yours.count + home.grabs.count + home.heldByOthers.count;
  const sampleIds = (await liveSampleCompanies(membership)).map((c) => c.id);
  const samples = sampleIds.length;
  // An owner's setup steps stay above the queue until they are done or hidden.
  const setup = membership.role === "owner" && !setupHidden((await cookies()).get(SETUP_COOKIE)?.value, workspaceId) ? await setupLeft(membership, sampleIds, now) : null;
  const windowDays = workspace.claimWindowDays;

  const toRow = (row: QueueRecord): QueueRowData => ({
    id: row.id,
    name: row.name,
    days: row.nextFollowUpAt ? daysBetween(row.nextFollowUpAt, now) : null,
    dueOn: row.nextFollowUpAt ? day(row.nextFollowUpAt) : null,
    note: row.lastNote,
    duplicate: duplicates.has(row.id),
    claim: {
      state: claimState(row, now, membership.userId),
      holderName: row.claimedBy?.name ?? null,
      until: row.claimExpiresAt ? day(row.claimExpiresAt) : null,
    },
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
              <Link href={`${base}/companies/${row.id}`} className="lg-qlater-row" data-later-id={row.id}>
                <span className="lg-qlater-name">{row.name}</span>
                <span className="lg-qlater-stage">
                  <StageGlyph stage={row.stage} size={14} aria-hidden="true" />
                  {STAGE_LABELS[row.stage]}
                </span>
                <span className="lg-qlater-due" data-none={row.nextFollowUpAt ? undefined : ""}>{row.nextFollowUpAt ? `Due ${day(row.nextFollowUpAt)}` : "Set a follow-up"}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="lg-muted lg-qhint">
          <Link href={`${base}/board`} className="lg-link">
            {home.yoursNotDue > home.yoursNotDueRows.length ? `See all ${home.yoursNotDue.toLocaleString("en-US")} on the board` : home.yoursNotDue === 1 ? "See it on the board" : "See them on the board"}
          </Link>
        </p>
      </div>
    ) : null;

  return (
    <QueueProvider today={today}>
      <div className="lg-queue">
        <PageHead
          title="Queue"
          count={total > 0 ? total : undefined}
          countLabel="due"
          countTitle={`${total.toLocaleString("en-US")} ${total === 1 ? "follow-up is" : "follow-ups are"} due today or overdue: yours, up for grabs and claimed by others`}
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

        {brief && <WeeklyBrief workspaceId={workspaceId} initial={brief} defaultOpen={briefStartsOpen} />}

        {setup && <SetupStrip workspaceId={workspaceId} steps={setup} />}

        {/* Still trying it with the sample sheet (first-run.tsx): one line saying so, and the way out. */}
        {samples > 0 && (
          <div className="lg-qsamples" role="note">
            <p>
              {samples === 1 ? "1 sample company is" : `${samples.toLocaleString("en-US")} sample companies are`} on your board: made up, to try things on.
              Remove them when your own list is in.
            </p>
            <RemoveSamples workspaceId={workspaceId} remove={removeSampleCompanies} />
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
                {day(home.upcoming.first)}.{" "}
                <Link href={`${base}/board`} className="lg-link">
                  See them on the board
                </Link>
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
              <p className="lg-muted lg-qhint">They answered, and nobody holds them now. Open one and claim it to keep the conversation going.</p>
              <ul className="lg-qlater-list" aria-labelledby="needs-owner-title">
                {home.needsOwnerRows.map((row) => (
                  <li key={row.id}>
                    <Link href={`${base}/companies/${row.id}`} className="lg-qlater-row" data-needs-owner-id={row.id}>
                      <span className="lg-qlater-name">{row.name}</span>
                      <span className="lg-qlater-stage">
                        <StageGlyph stage={row.stage} size={14} aria-hidden="true" />
                        {STAGE_LABELS[row.stage]}
                      </span>
                      <span className="lg-qlater-due" data-none={row.nextFollowUpAt ? undefined : ""}>{row.nextFollowUpAt ? `Due ${day(row.nextFollowUpAt)}` : "Set a follow-up"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {home.needsOwner > home.needsOwnerRows.length && (
                <p className="lg-muted lg-qhint">
                  <Link href={`${base}/board`} className="lg-link">
                    See all {home.needsOwner.toLocaleString("en-US")} on the board
                  </Link>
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
                <Link href={`${base}/board`} className="lg-link">
                  See the board
                </Link>
              </p>
            )}
          </HeldByOthers>
        )}

        {home.freshCount > 0 && <FreshLeads workspaceId={workspaceId} count={home.freshCount} defaultOpen={filters.never || total === 0} windowDays={windowDays} />}
      </div>
    </QueueProvider>
  );
}
