import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ActionForm } from "@/components/action-form";
import { BriefPanel } from "@/components/brief-panel";
import { ClaimPanel } from "@/components/claim-panel";
import { CompanyForm } from "@/components/company-form";
import { DraftPanel } from "@/components/draft-panel";
import { MoveToButton, ReopenButton, StageMover } from "@/components/stage-form";
import { Block } from "@/components/ledger/company/block";
import { ArchivedContacts, ContactsBlock } from "@/components/ledger/company/contacts";
import { HistoryBlock, OutreachBlock } from "@/components/ledger/company/entries";
import { DraftJump } from "@/components/ledger/company/draft-jump";
import { FollowUpDate } from "@/components/ledger/company/follow-up";
import { Freshness } from "@/components/ledger/freshness";
import { renderedAt } from "@/lib/rendered-at";
import { CompanyHeader } from "@/components/ledger/company/header";
import { LogHashFocus } from "@/components/ledger/company/log-hash-focus";
import { PreviousVersions } from "@/components/ledger/company/previous-versions";
import { AiOffNotice } from "@/components/ledger/ai-off-notice";
import { ChevronLeftIcon, ReleaseIcon } from "@/components/ledger/icons";
import { KeptNote } from "@/components/ledger/kept-note";
import { LogOutreachForm } from "@/components/ledger/log-form";
import { RouteMap } from "@/components/ledger/route-map";
import { BackToList } from "@/components/ledger/shell";
import { isDemoWorkspace } from "@/lib/demo/create";
import { isConfigured } from "@/lib/ai/client";
import { aiUsage, DAILY_DRAFTS_PER_PERSON, draftsToday } from "@/lib/ai/run";
import { requireMembershipOr404 } from "@/lib/authz";
import { factNumbers, ruleSupport } from "@/lib/claim-rules";
import { claimSupport } from "@/lib/claim-support";
import { claimView, dbNow, dbToday } from "@/lib/claims";
import { DETAIL_TAKE, getCompanyPage } from "@/lib/companies";
import { datesOf } from "@/lib/workspace-row";
import { recentDrafts } from "@/lib/drafts";
import { domainKey } from "@/lib/duplicates";
import { previousItems } from "@/lib/previous-versions";
import { latestBrief } from "@/lib/research/brief";
import { tierFacts } from "@/lib/research/section-checks";
import { isFeatureOn } from "@/lib/features";
import { listSources } from "@/lib/research/sources";
import { verifiedFacts } from "@/lib/facts";
import { REPLY_STAGES, TERMINAL_STAGES, STAGE_LABELS } from "@/lib/stages";
import { websiteHref } from "@/lib/validation";
import { workspaceRow } from "@/lib/workspaces";
import {
  addContact,
  archiveAsDuplicate,
  archiveCompany,
  claimCompany,
  forceRelease,
  logOutreach,
  moveStage,
  releaseClaim,
  removeContact,
  restorePreviousVersion,
  unarchiveCompany,
  updateCompany,
  updateContact,
} from "../actions";
import { checkDraft, draftEmail } from "../draft-actions";
import { acceptBriefItem, requestBrief } from "../brief-actions";
import { signedInMember } from "../../load-workspace";
import { pageTitle } from "../../page-title";
import "@/components/ledger/company.css";

// Drafting an email waits on the AI for up to 100 seconds. A research brief fetches pages (15 s)
// and then makes two AI calls of up to 100 seconds each, so the page allows 240 (Vercel's cap is 300).
export const maxDuration = 240;

// The company and what its page needs, read once per request: generateMetadata and the page share
// it (React cache), and it is one transaction (lib/companies.ts getCompanyPage). Not found and "in
// another workspace" look the same, so ids can't be probed. `older` loads up to 500 entries instead
// of the latest 100 outreach and 50 stage moves.
const loadPage = cache(async (workspaceId: string, companyId: string, olderOutreach: boolean, olderHistory: boolean) => {
  const { userId } = await requireMembershipOr404(workspaceId);
  return getCompanyPage({ userId, workspaceId }, companyId, {
    outreach: olderOutreach ? DETAIL_TAKE.max : DETAIL_TAKE.outreach,
    history: olderHistory ? DETAIL_TAKE.max : DETAIL_TAKE.history,
  });
});

const flags = async (searchParams: Promise<Record<string, string | string[] | undefined>>) => {
  const sp = await searchParams;
  return { olderOutreach: sp.outreach === "all", olderHistory: sp.history === "all" };
};

export async function generateMetadata({ params, searchParams }: PageProps<"/[workspaceId]/companies/[companyId]">): Promise<Metadata> {
  const { workspaceId, companyId } = await params;
  const { olderOutreach, olderHistory } = await flags(searchParams);
  const data = await loadPage(workspaceId, companyId, olderOutreach, olderHistory);
  // A missing company gets the same tab title as any other missing page.
  if (!data) return { title: { absolute: "Page not found | Coppice" } };
  return pageTitle(workspaceId, data.company.name);
}

// "example.com" for a link to https://www.example.com/a/very/long/path, so a long address never
// widens the page. The full address is in the link's title and accessible name.
function hostOf(href: string): string | null {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// The company page answers one question: what do I do next with this company? In reading order
// (which is also the keyboard order): the header (name, ⋯, one line of facts, the notes), the route
// map with "Move to", the claim ticket, the log card, the AI tools, the outreach, the contacts and the
// history. On a wide screen the header, route map and history sit on the left page and the claim, log
// and AI tools on the right, with the outreach ledger running under both pages (company.css grid
// areas). The contacts sit on the left page, or, when there is no log form to balance the right page
// (so the claim ticket would stand alone), under the claim ticket. Officers never see a control the server
// would refuse: on someone else's claim the stage is read-only and there is no archive or AI. An
// archived company has no claim, log or AI tools: the same ticket says ARCHIVED and carries Unarchive, its only button.
// Values changed in the last hour sit under the notes and under each contact, each with Restore.
export default async function CompanyPage({ params, searchParams }: PageProps<"/[workspaceId]/companies/[companyId]">) {
  const { workspaceId, companyId } = await params;
  const { userId, role } = await requireMembershipOr404(workspaceId);
  const tenant = { userId, workspaceId };
  const { olderOutreach, olderHistory } = await flags(searchParams);
  const data = await loadPage(workspaceId, companyId, olderOutreach, olderHistory);
  if (!data) notFound();
  const { company, industries, templates, lookAlikes, previousVersions } = data;
  // The time and date come from the database, the same clock the claim SQL uses (one read per request).
  const now = await dbNow();
  const dates = await datesOf(workspaceId);
  const { day, dayMaybeYear, dayString } = dates;
  const today = await dbToday(workspaceId);
  const thisYear = Number(today.slice(0, 4));

  const isOwner = role === "owner";
  const archived = company.archivedAt !== null;
  // Values replaced in the last hour, with a Restore for each (none on an archived company). The ages
  // use the same database time as the read (dbNow is shared by the whole request).
  const versions = previousItems(
    previousVersions,
    { company: { name: company.name, industry: company.industry, website: company.website, notes: company.notes }, contacts: company.contacts },
    userId,
    now,
    dates,
  );
  const previous =
    !archived && versions.company.length > 0 ? (
      <PreviousVersions items={versions.company} ids={{ workspaceId, companyId: company.id }} restore={restorePreviousVersion} boxed drawnAt={now.getTime()} />
    ) : null;
  const closed = TERMINAL_STAGES.includes(company.stage);
  const claim = claimView(company, now, userId);
  // Someone else's live claim, seen by an officer: the server refuses moves, logs and archive.
  const heldByOther = claim === "theirs" && !isOwner;
  const canControl = !archived && !heldByOther;
  // "Undo" beside a "Got the reply" badge: for whoever holds the company, or, when nobody does (a
  // free or closed company), the owner. Everyone else just reads the badge.
  const canUndoReply = !archived && (claim === "mine" || claim === "expired-mine" || (isOwner && claim !== "theirs"));
  const canLog = !archived && !closed && (claim === "mine" || claim === "expired-mine");
  // What a picked template is filled in with. Read only where the log form is drawn.
  const fillIns = canLog ? { contacts: company.contacts, senderName: (await signedInMember(workspaceId)).user.name, orgName: (await workspaceRow(workspaceId)).name } : undefined;
  // The AI tools: never on an archived or closed company, nor for an officer on someone else's claim.
  // Drafting claims the company, so it's offered only when that could work.
  const showAi = !archived && !closed && !heldByOther;
  const canDraft = showAi && claim !== "theirs";
  const configured = isConfigured();
  // Read only when the AI tools will show. The usage comes first (it says whether AI is on); then
  // the drafting reads together, then the research reads together, so at most three run at once.
  const ai = showAi && configured ? await aiUsage(tenant) : null;
  // The Who to contact brief also waits on its switch (lib/features.ts); off, nothing about it is read.
  const researchOn = showAi && configured && ai !== null && ai.enabled && isFeatureOn("SHOW_RESEARCH_BRIEF");
  // Facts load whenever drafting or research shows: the brief needs them to tell an owner viewing
  // someone else's company whether a tier fact exists, even though only the drafter uses their text.
  const [facts, drafts, draftedToday] = await Promise.all([
    (canDraft || researchOn) && ai?.enabled ? verifiedFacts(tenant) : [],
    canDraft && ai?.enabled ? recentDrafts(tenant, companyId) : [],
    canDraft && ai?.enabled ? draftsToday(tenant) : 0,
  ]);
  const drafterFacts = canDraft ? facts : [];
  const hasTierFacts = tierFacts(facts, now).length > 0;
  // What the Claim Checker's rules may also accept: this company's accepted research and history.
  const support = canDraft && ai?.enabled ? await claimSupport(tenant, companyId, today) : null;
  const [sources, brief] = await Promise.all([researchOn ? listSources(tenant) : [], researchOn ? latestBrief(tenant, companyId) : null]);
  const companyDomain = domainKey(company.website);

  const href = websiteHref(company.website);
  const outcome = closed ? company.stageChanges.find((s) => s.toStage === company.stage) : undefined;
  const meta = archived ? null : closed ? (
    <span>
      {STAGE_LABELS[company.stage]}
      {outcome ? ` ${day(outcome.changedAt)}` : ""}
    </span>
  ) : (
    <FollowUpDate
      workspaceId={workspaceId}
      companyId={company.id}
      companyName={company.name}
      on={company.nextFollowUpAt ? dayString(company.nextFollowUpAt) : null}
      today={today}
      // The holder, or anyone while nobody holds it: owners are not exempt (lib/claims.ts setFollowUp).
      canEdit={claim !== "theirs"}
    />
  );

  const query = (o: boolean, h: boolean) => {
    const parts = [o ? "outreach=all" : "", h ? "history=all" : ""].filter(Boolean);
    return parts.length > 0 ? `?${parts.join("&")}` : "?";
  };
  const olderOutreachHref = query(true, olderHistory);
  const olderHistoryHref = query(olderOutreach, true);

  const editForm = !archived ? (
    <CompanyForm
      // Adding a brief item to the notes changes them on the server; a new key reloads the form so
      // it shows (and later saves against) the new notes.
      key={`details-${brief?.id ?? ""}-${[...(brief?.items ?? []), ...(brief?.inboxes ?? [])].filter((i) => i.accepted).length}`}
      mode="edit"
      workspaceId={workspaceId}
      companyId={company.id}
      industries={industries}
      initial={{ name: company.name, industry: company.industry ?? "", website: company.website ?? "", notes: company.notes ?? "" }}
      save={updateCompany}
      unarchive={unarchiveCompany}
      archiveAsDuplicate={archiveAsDuplicate}
    />
  ) : null;

  const header = (
    <CompanyHeader
      name={company.name}
      industry={company.industry}
      website={company.website}
      href={href}
      host={href ? hostOf(href) : null}
      meta={meta}
      notes={company.notes}
      editForm={editForm}
      previous={previous}
      menu={
        archived
          ? null
          : {
              workspaceId,
              companyId: company.id,
              canEdit: true,
              canControl,
              stageItem: closed ? "reopen" : claim === "theirs" ? "move" : null,
              archive: archiveCompany,
              archiveAsDuplicate,
              lookAlikes,
            }
      }
    />
  );

  // With no AI on the server everyone reads one line saying so. With the workspace's switch off there
  // is nothing to open: an owner gets one line with the way to turn it on, an officer (who can't)
  // sees no AI section at all.
  const aiOff = showAi && configured && !(ai?.enabled ?? (await workspaceRow(workspaceId)).aiEnabled);
  // A try-it copy shows no AI section when AI can't run, rather than a line that reads as broken.
  const demoAiOff = !configured && (await isDemoWorkspace(workspaceId));
  // The "AI is off" line only stands under a log form (you hold the company and could draft): on
  // a company you don't hold it would float under the ticket with nothing it explains.
  const aiTools = !(showAi && (canDraft || researchOn)) || demoAiOff ? null : !configured ? (
    // Said once, to an owner who could act on it; an officer just doesn't see AI tools here.
    isOwner && canLog ? <AiOffNotice isOwner workspaceId={workspaceId} className="lg-hint lg-aitools-off" id="draft-email" /> : null
  ) : aiOff ? (
    isOwner && canLog ? (
      <AiOffNotice isOwner workspaceId={workspaceId} lead="AI drafting is off for this workspace." className="lg-hint lg-aitools-off" id="draft-email" />
    ) : null
  ) : (
    // Open, under both pages on a wide screen: the drafts get the full width, two letters side by side.
    <section className="lg-block lg-aitools" data-tour="ai-tools" aria-label="AI tools">
      {canDraft &&
        (!configured ? (
          <p id="draft-email" className="lg-hint">
            AI drafting isn&apos;t available right now. Everything else here works without it.
          </p>
        ) : !ai?.enabled ? null : (
          <DraftPanel
            workspaceId={workspaceId}
            companyId={company.id}
            contacts={company.contacts}
            hasOutreach={company.outreachTotal > 0}
            factCount={drafterFacts.length}
            usage={{ used: ai.used, limit: ai.limit }}
            daily={{ used: draftedToday, limit: DAILY_DRAFTS_PER_PERSON }}
            initialDrafts={drafts}
            today={today}
            rules={{ factNumbers: factNumbers(drafterFacts), website: company.website, ...(support ? { support: ruleSupport(support) } : {}) }}
            templates={templates}
            actions={{ draft: draftEmail, check: checkDraft, logOutreach }}
          />
        ))}
      {researchOn && ai && (
        <div data-tour="research-brief">
          <BriefPanel
            workspaceId={workspaceId}
            companyId={company.id}
            sources={sources.map((source) => {
              // Pages on the company's own domain start ticked. This only picks among approved
              // pages; the website itself is never approved by being on the company.
              const host = new URL(source.url).hostname;
              const site = domainKey(host);
              const suggested = companyDomain !== null && site !== null && (site === companyDomain || site.endsWith(`.${companyDomain}`));
              return { id: source.id, label: source.label, host, url: source.url, suggested };
            })}
            isOwner={isOwner}
            hasTierFacts={hasTierFacts}
            usage={{ used: ai.used, limit: ai.limit }}
            initialBrief={brief}
            actions={{ request: requestBrief, accept: acceptBriefItem }}
          />
        </div>
      )}
    </section>
  );

  // "Draft an email" near the top jumps down to the drafter, when there is one to jump to.
  const canJumpToDraft = canDraft && configured && !aiOff && !demoAiOff && Boolean(ai?.enabled);
  const showMove = canControl && !closed && claim !== "theirs";

  const history = (
    <HistoryBlock
      changes={company.stageChanges}
      total={company.stageChangeTotal}
      thisYear={thisYear}
      olderHref={olderHistoryHref}
      followUps={{ list: company.followUpChanges, total: company.followUpChangeTotal }}
      defaultOpen={olderHistory}
      outreach={archived ? { list: company.outreach, total: company.outreachTotal, olderHref: olderOutreachHref, older: olderOutreach } : undefined}
    />
  );

  // The empty Outreach block says what comes next for this viewer: log (you hold it), claim (free),
  // or who holds it. Nothing once it is closed or archived.
  const outreachHint =
    archived || closed ? null : canLog ? (
      <>
        {claim === "expired-mine" ? "Your claim ran out." : "It's yours."}{" "}
        <a href="#log-outreach" className="lg-link">
          {claim === "expired-mine" ? "Log outreach" : "Log your first email or call"}
        </a>{" "}
        {claim === "expired-mine" ? "to take it again." : "after you send it."}
      </>
    ) : claim === "theirs" ? (
      `Claimed by ${company.claimedBy?.name ?? "someone else"}${company.claimExpiresAt ? ` until ${day(company.claimExpiresAt)}` : ""}. They log the outreach here.`
    ) : (
      "Claim it, then log your first email or call."
    );

  const outreach = (
    <OutreachBlock
      workspaceId={workspaceId}
      companyId={company.id}
      companyName={company.name}
      outreach={company.outreach}
      total={company.outreachTotal}
      thisYear={thisYear}
      olderHref={olderOutreachHref}
      older={olderOutreach}
      canMarkReply={canControl && REPLY_STAGES.includes(company.stage)}
      canUnmarkReply={canUndoReply}
      declined={company.stage === "DECLINED"}
      emptyHint={outreachHint}
    />
  );

  // The contacts always sit on the left page, under the route, whoever holds the claim: claiming
  // or releasing changes only the right page, so nothing you were reading jumps across.
  const contacts = archived ? (
    <ArchivedContacts contacts={company.contacts} />
  ) : (
    <ContactsBlock
      workspaceId={workspaceId}
      companyId={company.id}
      contacts={company.contacts}
      readOnly={false}
      actions={{ add: addContact, update: updateContact, remove: removeContact }}
      previous={versions.contacts}
      restore={restorePreviousVersion}
      stamp={now.getTime()}
    />
  );

  // An archived company has no claim: the same ticket, in the same place, says it is put away and
  // carries the one button, Unarchive. It reuses the claim ticket's stub, notches and body
  // (company.css .lg-ticket). The record keeps when it was archived, not who did it.
  const archivedTicket = archived && company.archivedAt && (
    <section id="archived-banner" className="lg-ticket" data-kind="archived" aria-labelledby="archived-h" aria-describedby="archived-text" tabIndex={-1}>
      <div className="lg-ticket-stub" aria-hidden="true">
        <ReleaseIcon size={22} className="lg-ticket-icon" />
        <span className="lg-ticket-word">Archived</span>
      </div>
      <div className="lg-ticket-body">
        <h2 id="archived-h" className="lg-ticket-eyebrow lg-tag" tabIndex={-1}>
          Archive
        </h2>
        <div className="lg-ticket-main">
          <p id="archived-text" className="lg-ticket-text">
            Archived {day(company.archivedAt)}.
          </p>
          <ActionForm
            action={unarchiveCompany}
            submitLabel="Unarchive"
            primary
            small
            successMessage={`${company.name} is back on the board.`}
            focusAfter=".lg-company h1"
            className="lg-ticket-form"
          >
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="companyId" value={company.id} />
            {/* Stay on this page (no redirect to itself), so the form can hand focus to the heading. */}
            <input type="hidden" name="stay" value="board" />
          </ActionForm>
        </div>
        <p className="lg-hint lg-ticket-hint">Hidden from the board and queue. Its history is kept.</p>
      </div>
    </section>
  );

  const body = (
    <article className="lg-company" data-layout="spread">
      <BackToList workspaceId={workspaceId} className="lg-back" icon={<ChevronLeftIcon size={18} />} />

      {/* Keyed by archived: archiving slides this sheet away, and the archived page is a new one. */}
      <div className="lg-cogrid" key={archived ? "archived" : "live"}>
        <div className="lg-co-head">{header}</div>
        <div className="lg-co-route">
          <RouteMap stage={company.stage} stageChanges={company.stageChanges} hasOutreach={company.outreachTotal > 0} />
          {(showMove || canJumpToDraft) && (
            <div className="lg-co-acts">
              {showMove && <MoveToButton />}
              {canJumpToDraft && <DraftJump />}
            </div>
          )}
        </div>
        <div className="lg-co-side">
          {archived ? (
            archivedTicket
          ) : (
            <>
              <ClaimPanel
                timeZone={dates.timeZone}
                workspaceId={workspaceId}
                companyId={company.id}
                companyName={company.name}
                stage={company.stage}
                role={role}
                state={claim}
                holderName={company.claimedBy?.name ?? null}
                expiresAt={company.claimExpiresAt}
                claimedVia={company.claimedVia}
                now={now}
                actions={{ claim: claimCompany, release: releaseClaim, forceRelease }}
              />
              {canLog && (
                // The queue's "Log outreach" links jump here (and LogHashFocus readies the form).
                <Block id="log-outreach" title="Log outreach" data-tour="log-outreach" className="lg-logcard">
                  <LogOutreachForm workspaceId={workspaceId} companyId={company.id} action={logOutreach} today={today} templates={templates} fillIns={fillIns} pickFirst={company.outreachTotal === 0} settleInto="#outreach .lg-entries" />
                  <LogHashFocus />
                </Block>
              )}
              {closed && (
                // A closed company has no claim and no log form: its outcome stands there instead.
                <Block title={STAGE_LABELS[company.stage]} className="lg-logcard lg-closedcard">
                  <p>
                    {outcome ? `${outcome.changedBy.name} moved it here on ${dayMaybeYear(outcome.changedAt, now)}.` : "It was added here already closed."} It is off the queue and nobody
                    holds it.
                  </p>
                  {canControl && <ReopenButton />}
                </Block>
              )}
              {!canLog && <KeptNote companyId={company.id} />}
              {!canLog && !closed && claim !== "theirs" && (
                // Nobody holds it: the log form's place shows what claiming opens, greyed, so the
                // right page is never an empty column.
                <Block title="Log outreach" className="lg-logcard lg-loglocked">
                  <div className="lg-loglocked-fields" aria-hidden="true">
                    <span>Email or call</span>
                    <span>Date</span>
                    <span className="lg-loglocked-wide">What happened</span>
                  </div>
                  <p className="lg-hint">Claim it to log your emails and calls here.</p>
                </Block>
              )}
            </>
          )}
        </div>
        {/* After the side page (so on a phone it follows the log form), under both pages on a wide screen. */}
        {!archived && aiTools && <div className="lg-co-ai">{aiTools}</div>}
        {/* After the side page in the markup (so on a phone it still follows the log form), under both pages on a wide screen. */}
        {!archived && <div className="lg-co-outreach">{outreach}</div>}
        <div className="lg-co-contacts">{contacts}</div>
        <div className="lg-co-history">{history}</div>
      </div>
    </article>
  );

  if (archived) return body;
  return (
    <StageMover workspaceId={workspaceId} companyId={company.id} companyName={company.name} stage={company.stage} action={moveStage}>
      <Freshness at={renderedAt()} />
      {body}
    </StageMover>
  );
}
