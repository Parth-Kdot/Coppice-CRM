import { CAPSULE_PRIVACY } from "@/lib/capsule/limits";
import { WEEKLY_BRIEF_PRIVACY } from "@/lib/weekly-brief/privacy";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { RemoveSamples } from "@/components/importer/remove-samples";
import { DemoAiNote } from "@/components/ledger/demo-note";
import { AssistantActivityList } from "@/components/ledger/assistant-activity";
import { ConnectAgents } from "@/components/ledger/connect-agents";
import { DeleteAccountForm } from "@/components/ledger/delete-account";
import { Disclosure } from "@/components/ledger/disclosure";
import { Freshness } from "@/components/ledger/freshness";
import { LockIcon, WarningIcon } from "@/components/ledger/icons";
import { CopyInviteButton, DeleteWorkspaceForm, InviteForm, MemberList, OpenFromHash, type MemberRow } from "@/components/ledger/invite-form";
import { ResearchSourcesSection } from "@/components/ledger/research-sources";
import { SettingSwitch } from "@/components/ledger/setting-switch";
import { TimeZoneForm } from "@/components/ledger/time-zone-field";
import { zoneLabel } from "@/lib/time-zones";
import { Meter } from "@/components/ledger/meter";
import { PageHead } from "@/components/ledger/shared";
import { ShowMore } from "@/components/ledger/show-more";
import { Stepper } from "@/components/ledger/stepper";
import { TemplatesSection } from "@/components/ledger/templates-section";
import { isConfigured } from "@/lib/ai/client";
import { demoDisplayEmail, isDemoEmail, isDemoWorkspace } from "@/lib/demo/create";
import { soleOwnerMessage, soleOwnerOf } from "@/lib/account";
import { factNumbers } from "@/lib/claim-rules";
import { features } from "@/lib/features";
import { AI_WINDOW_DAYS, aiUsageDetail } from "@/lib/ai/run";
import { NEED_MORE_ANSWERS, needMoreState, type NeedMoreAnswer } from "@/lib/ai/need-more";
import { describeAiFailures, describeAiUsage, NOT_COUNTED_NOTE } from "@/lib/ai/usage";
import { requireMembershipOr404, roleLabel } from "@/lib/authz";
import { datesIn } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { liveSampleCompanies } from "@/lib/import-sample-server";
import { verifiedFacts } from "@/lib/facts";
import { getProgress } from "@/lib/onboarding";
import { AI_LIMIT_MAX, CLAIM_WINDOW_MAX_DAYS, CLAIM_WINDOW_MIN_DAYS, WORKSPACE_NAME_MAX } from "@/lib/limits";
import { mcpResourceUrl } from "@/lib/mcp/config";
import { ACTIVITY_SHOWN, listActivity } from "@/lib/mcp/activity-list";
import { accessLabel, listConnections } from "@/lib/mcp/connections";
import { listSources } from "@/lib/research/sources";
import { renderedAt } from "@/lib/rendered-at";
import { toRole } from "@/lib/roles";
import { getExperimentView } from "@/lib/template-lab/lab";
import { listTemplates } from "@/lib/templates";
import { firstOwnerMessage, firstOwnerOf, ONLY_OWNER_MESSAGE, workspaceRow } from "@/lib/workspaces";
import {
  cancelInvitation,
  changeMemberRole,
  deleteWorkspace,
  inviteMember,
  leaveWorkspace,
  removeMember,
  renameWorkspace,
  updateTimeZone,
  answerNeedMore,
  updateAiSettings,
  updateClaimWindow,
  updateMcpSettings,
} from "./actions";
import { disconnectAssistant } from "./assistant-actions";
import { addResearchSource, archiveResearchSource, renameResearchSource, setResearchSourceLane } from "./source-actions";
import "@/components/ledger/pages.css";
import "@/components/ledger/settings.css";
import { EmailText } from "@/components/ledger/email-text";
import { removeSampleCompanies } from "../import/actions";
import { pageTitle } from "../page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/settings">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Settings");
}

// What the workspace's AI switch does, in one line, then everything it turns on, said the same way
// to owners and officers. Research briefs and Prospect Scout are listed only while they are shown.
const AI_LEAD = "AI helps draft emails, read sheets and summarize your year. Nothing is sent while it's off.";
function aiFeatureList(flags: { SHOW_RESEARCH_BRIEF: boolean; SHOW_PROSPECT_SCOUT: boolean }): string[] {
  return [
    "Reading your sponsorship packet into a fact sheet",
    "Pitch drafts and the fact check",
    ...(flags.SHOW_RESEARCH_BRIEF ? ["Who to contact research briefs"] : []),
    ...(flags.SHOW_PROSPECT_SCOUT ? ["Prospect Scout"] : []),
    "Smart import",
    "The Monday brief",
    "Ask Coppice",
    "Time Capsule cards read from notes",
    "Explain these numbers on Stats",
    "The Template Lab",
  ];
}
function AiFeatures({ items }: { items: string[] }) {
  return (
    <Disclosure variant="inline" summary="What it turns on" className="lg-set-aifeat">
      <ul className="lg-rules">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Disclosure>
  );
}

// A name an agent registered with, set apart (first-strong isolate) inside a sentence, so a
// name in a right-to-left script can't reorder the punctuation around it, as <bdi> does in the row.
const isolate = (name: string) => `\u2068${name}\u2069`;

// The AI feature's state, in one place, so the summary, the body and the officer's line agree.
type AiState = "on" | "off" | "unavailable";
const AI_STATE_LABEL: Record<AiState, string> = { on: "On", off: "Off", unavailable: "Not available" };
function aiState(enabled: boolean): AiState {
  if (!isConfigured()) return "unavailable";
  return enabled ? "on" : "off";
}

// The three files of Settings > Export your data (app/api/workspaces/[workspaceId]/export).
const EXPORT_LINKS = [
  { what: "companies", label: "Download companies" },
  { what: "contacts", label: "Download contacts" },
  { what: "outreach", label: "Download outreach" },
];

// Settings: Members open at the top (the one thing people come here for), then every other section
// collapsed to one line, most used first. Officers see the members, the claim window, AI's state and
// the read-only sections; everything an officer can't change is either a sentence or left out.
const NEED_MORE_LABEL: Record<NeedMoreAnswer, string> = { YES: "Yes", MAYBE: "Maybe", NO: "No" };

export default async function SettingsPage({ params }: PageProps<"/[workspaceId]/settings">) {
  const { workspaceId } = await params;
  const me = await requireMembershipOr404(workspaceId);
  const isOwner = me.role === "owner";

  // Already read by the membership check (React cache).
  const workspace = await workspaceRow(workspaceId);
  const isAiOn = aiState(workspace.aiEnabled) === "on";
  // None of these needs another's answer, so all are asked for at once. Each is a query or a withTenant
  // transaction of its own; past the pool's five connections (lib/db.ts) the rest wait for a free
  // one, which is still sooner than waiting for a whole round to finish.
  const [members, invitations, connections, ai, templates, ownerSources, activity, experiment, facts, progress, needMore, inDemo, soleOwned, samples] = await Promise.all([
    prisma.membership.findMany({
      where: { workspaceId },
      // Emails are only loaded for owners, so they never reach an officer's browser at all.
      select: { id: true, userId: true, role: true, createdAt: true, ownerSince: true, user: { select: { name: true, email: isOwner } } },
      // The id breaks ties (an import of members can share a timestamp), so rows never swap places.
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    isOwner
      ? prisma.invitation.findMany({
          where: { workspaceId, status: "pending", expiresAt: { gt: new Date() } },
          select: { id: true, email: true, role: true, expiresAt: true },
          orderBy: { createdAt: "desc" },
        })
      : [],
    // Your own assistants only (lib/mcp/connections.ts).
    listConnections(me.userId),
    aiUsageDetail(me),
    listTemplates(me),
    isOwner ? listSources(me) : null,
    listActivity(me, { aiOn: isAiOn }),
    // The running experiment's templates are locked in the list below (their text, and archiving them).
    getExperimentView(me),
    // The verified facts' numbers feed the template rule warnings.
    verifiedFacts(me),
    // The person's tour progress, for the AI tour offered once AI is on.
    getProgress(me),
    // Owners also get whether the workspace ran into an AI limit lately, for "Need more?".
    isOwner ? needMoreState(me) : null,
    // A try-it copy says plainly that AI is off there, so it never reads as a broken product.
    isDemoWorkspace(workspaceId),
    // The workspaces that keep this person from deleting their account, if any.
    soleOwnerOf(me.userId),
    isOwner ? liveSampleCompanies(me).then((found) => found.length) : 0,
  ]);
  const state = aiState(ai.enabled);
  const demo = state === "unavailable" && inDemo;
  const aiOn = state === "on";
  // The owner's feature switches (lib/features.ts). Research pages only feed the brief and Scout,
  // so with both off their section is not shown (saved pages stay saved).
  const flags = features();
  const researchShown = flags.SHOW_RESEARCH_BRIEF || flags.SHOW_PROSPECT_SCOUT;
  // Research pages: owners always manage them; officers see them only while the feature is on.
  const sources = ownerSources ?? (aiOn ? await listSources(me) : []);

  const { day } = datesIn(workspace.timeZone);
  const firstOwner = firstOwnerOf(members);
  // My own row first, then everyone else in the order they joined.
  const rows: MemberRow[] = members
    .map((m) => ({
      id: m.id,
      name: m.user.name,
      // A demo member's stored address only marks the copy for cleanup; show a plain club address.
      email: isDemoEmail(m.user.email) ? demoDisplayEmail(m.user.name) : (m.user.email ?? null),
      role: toRole(m.role),
      // The first owner's row says why the others can't demote or remove them.
      locked: m.id === firstOwner?.id ? firstOwnerMessage(m.user.name) : undefined,
      joined: day(m.createdAt),
      isMe: m.userId === me.userId,
    }))
    .sort((a, b) => Number(b.isMe) - Number(a.isMe));
  const ownerCount = rows.filter((r) => r.role === "owner").length;

  const ids = <input type="hidden" name="workspaceId" value={workspaceId} />;
  const atLimit = ai.used >= ai.limit;
  const claimLine = `Claims last ${workspace.claimWindowDays} ${workspace.claimWindowDays === 1 ? "day" : "days"}`;
  const aiSummary = demo ? "Off in the demo" : state === "unavailable" ? AI_STATE_LABEL[state] : atLimit && state === "on" ? "On · credits used up for now" : `${AI_STATE_LABEL[state]} · ${ai.used} of ${ai.limit} credits`;

  return (
    <div className="lg-page-settings lg-settings">
      <OpenFromHash />
      <Freshness at={renderedAt()} />
      <PageHead title="Settings" />

      <section className="lg-set-members lg-setcard" aria-labelledby="set-members" data-tour="settings-members" id="members">
        <h2 id="set-members" className="lg-h2 lg-set-h2">
          Members
          <span className="lg-set-h2-count">
            {" "}
            {rows.length}
            {invitations.length > 0 && <> · {invitations.length} invited</>}
          </span>
        </h2>
        <MemberList
          members={rows}
          isOwner={isOwner}
          ownerCount={ownerCount}
          onlyOwnerMessage={ONLY_OWNER_MESSAGE}
          workspaceName={workspace.name}
          workspaceId={workspaceId}
          actions={{ changeRole: changeMemberRole, remove: removeMember, leave: leaveWorkspace }}
        />
        {isOwner && (
          <>
            {/* Officers should meet the club's own companies, not the practice ones. */}
            {samples > 0 && !inDemo && (
              <div className="lg-set-samples" role="note">
                <p>{samples === 1 ? "1 sample company is" : `${samples} sample companies are`} still on the board. Remove {samples === 1 ? "it" : "them"} {rows.length > 1 ? "when your own list is in." : "before your officers arrive?"}</p>
                <RemoveSamples workspaceId={workspaceId} remove={removeSampleCompanies} count={samples} label={`Remove ${samples === 1 ? "it" : "them"}`} />
              </div>
            )}
            <InviteForm workspaceId={workspaceId} workspaceName={workspace.name} action={inviteMember} demo={inDemo} />
            {invitations.length > 0 && (
              <div className="lg-set-invites">
                <h3 className="lg-tag">Waiting to join</h3>
                <ShowMore initial={5} label="invitations" as="ul" listClassName="lg-invitelist">
                  {invitations.map((invite) => (
                    <li key={invite.id}>
                      <div className="lg-invite-text">
                        <p className="lg-invite-email">
                          <EmailText email={invite.email} />
                        </p>
                        <p className="lg-hint">
                          {roleLabel(toRole(invite.role ?? "member"))} · not joined yet · expires {day(invite.expiresAt)}
                        </p>
                      </div>
                      <div className="lg-invite-acts">
                        <CopyInviteButton
                          email={invite.email}
                          role={toRole(invite.role ?? "member")}
                          until={day(invite.expiresAt)}
                          workspaceName={workspace.name}
                        />
                        <ActionForm
                          action={cancelInvitation}
                          submitLabel="Cancel"
                          submitAriaLabel={`Cancel invitation for ${invite.email}`}
                          successMessage="Invitation canceled."
                          focusAfter="#set-members"
                          leaveRow
                          className="lg-invite-cancel"
                          small
                        >
                          {ids}
                          <input type="hidden" name="invitationId" value={invite.id} />
                        </ActionForm>
                      </div>
                    </li>
                  ))}
                </ShowMore>
              </div>
            )}
          </>
        )}
      </section>

      <ConnectAgents
        address={mcpResourceUrl()}
        status={inDemo ? "demo" : workspace.mcpEnabled ? "on" : "off"}
        isOwner={isOwner}
        control={
          // A demo copy can't switch agents on: it shows the "Demo" pill and its note instead.
          isOwner && !inDemo ? (
            // The owner's switch, at the top of the section it governs. Saves the moment it is
            // switched (the same server action, owners only, refused in a demo copy).
            <SettingSwitch
              title="Allow agents in this workspace"
              description={
                <p>
                  {workspace.mcpEnabled
                    ? "Members can connect their own agent and work here as themselves. Turning it off blocks every one at once."
                    : "Off, so a connection would be refused. Turn it on and the steps below work straight away."}
                </p>
              }
              enabled={workspace.mcpEnabled}
              fields={{ workspaceId }}
              action={updateMcpSettings}
              confirmOn={{
                title: `Let members connect agents to ${workspace.name}?`,
                message: "What an agent reads, contact names and emails included, goes to the AI company behind it.",
                confirmLabel: "Turn agents on",
              }}
              onText="Agents are on. Members can connect theirs with the steps below."
              offText="Agents are off. Every connected one is blocked here until you turn them back on."
              dataTour="mcp-switch"
              quiet
            />
          ) : null
        }
        accessHint={`Your connected agents (${connections.length === 0 ? "none yet" : connections.length}) and what agents changed`}
        access={
          <div className="lg-agents-access">
            <Disclosure variant="inline" summary="What an agent can and cannot do">
              <p className="max-w-[66ch]">
                Members can connect their own agent (any that supports remote MCP servers) to read this workspace and, if they allow it, make
                changes as them: companies, contacts, claims, outreach, follow-ups, stages, imports and, for owners, facts, templates,{" "}
                {researchShown && "research pages, "}template experiments and the year-end handoff. It follows the same rules as the member. An agent cannot delete
                contacts, facts or uploaded packets, and it cannot change members, roles, invitations, the claim window, the AI settings or this
                switch. Claims, outreach, stage moves and follow-up dates are marked &quot;via agent&quot; in a company&apos;s history, and
                every change is listed below. Lines about who is leaving show to owners only.
              </p>
            </Disclosure>
            {/* One calm line on where read data goes; the full list waits behind the disclosure. */}
            <p className="lg-mcp-privacy max-w-[66ch]">Whatever an agent reads here is also seen by the AI company behind it.</p>
            <Disclosure variant="inline" summary="What an agent can read">
              <p className="max-w-[66ch]">
                Company names and notes, contact names, emails and titles, the values a change replaced in the last hour, outreach notes,
                members&apos; names, facts, templates, stats and handoff cards. Owners&apos; agents also get members&apos; emails and unverified
                facts. It goes to the AI company under that company&apos;s terms, and Coppice&apos;s own masking does not apply.
              </p>
            </Disclosure>
            <h3 className="lg-h3 mt-4" id="set-mcp-mine">
              Your connected agents
            </h3>
            <p className="lg-hint max-w-[66ch]">
              Only you see this list. Removing Coppice inside your agent may not cut its access. Disconnect here to cut it right away, in every
              workspace you are in. If an owner turns agents off, every one is blocked in this workspace until they are turned back on.
            </p>
            {connections.length === 0 ? (
              <p className="mt-2">None connected.</p>
            ) : (
              <div className="lg-set-invites !mt-2">
                <ShowMore initial={5} label="agents" as="ul" listClassName="lg-invitelist" listLabel="Your connected agents">
                  {connections.map((c) => (
                    <li key={c.clientId}>
                      <div className="lg-invite-text">
                        {/* The name is whatever the agent registered with: cleaned, and isolated so it can't reorder the text around it. */}
                        <p className="lg-invite-email">
                          <bdi>{c.name}</bdi>
                        </p>
                        <p className="lg-hint">
                          {!workspace.mcpEnabled && <>Off in this workspace · </>}
                          Returns to {c.returnsTo} · {accessLabel(c)} · allowed {day(c.allowedAt)}
                          {c.identifiedBy && (
                            <>
                              {" "}
                              · Its details come from <bdi>{c.identifiedBy}</bdi>
                            </>
                          )}
                          {c.lastRenewedAt && <> · last connected {day(c.lastRenewedAt)}</>}
                        </p>
                      </div>
                      <ActionForm
                        action={disconnectAssistant}
                        submitLabel="Disconnect"
                        danger
                        submitAriaLabel={`Disconnect ${isolate(c.name)}`}
                        confirmMessage={`Disconnect ${isolate(c.name)}? It loses access to Coppice at once, in every workspace. To use it again, connect it again.`}
                        successMessage={`${isolate(c.name)} disconnected.`}
                        focusAfter="#set-mcp-mine"
                        leaveRow
                        refreshOnError
                        className="lg-invite-cancel"
                        small
                      >
                        {ids}
                        <input type="hidden" name="clientId" value={c.clientId} />
                      </ActionForm>
                    </li>
                  ))}
                </ShowMore>
              </div>
            )}
            <h3 className="lg-h3 mt-4" id="set-mcp-changes">
              What agents changed
            </h3>
            <p className="lg-hint max-w-[66ch]">
              Every member sees this list, with each agent&apos;s name. Lines about who is leaving show to owners only. It shows the last{" "}
              {ACTIVITY_SHOWN} changes in this workspace, newest first.
            </p>
            <AssistantActivityList items={activity} timeZone={workspace.timeZone} />
            {!isOwner && (
              <p className="mt-3">
                {workspace.mcpEnabled ? "Agents are on in this workspace. Only owners can change this." : "Only owners can turn agents on."}
              </p>
            )}
          </div>
        }
      />

      <div className="lg-set-more">
        <Disclosure summary="AI features" count={aiSummary} data-tour="ai-usage" id="ai">
          {/* Coppice's own AI, kept apart from the agents section above: different switch, different
              credits, different data paths. */}
          <p className="lg-set-aikind">
            Coppice&apos;s own AI, built into the app. Separate from the agents you connect above, which never use these credits.
          </p>
          <div className="mb-3">
            <DemoAiNote>In the demo, AI output is a sample from a script and nothing is sent to an AI provider. The details below describe a real workspace.</DemoAiNote>
          </div>
          {demo ? (
            <p className="mb-3">AI drafting is switched off in the demo.</p>
          ) : (
            state === "unavailable" &&
            (isOwner ? (
              <p className="lg-error !mt-0 mb-3">
                <WarningIcon size={16} />
                <span>AI isn&apos;t working on Coppice right now. Your choice is saved and applies when it&apos;s back.</span>
              </p>
            ) : (
              <p className="mb-3">AI isn&apos;t working on Coppice right now. Everything else works as usual.</p>
            ))
          )}
          {isOwner ? (
            <SettingSwitch
              title="AI for this workspace"
              enabled={ai.enabled}
              fields={{ workspaceId, limit: String(ai.limit) }}
              action={updateAiSettings}
              // In the demo nothing is sent, so there is nothing to agree to.
              confirmOn={
                inDemo
                  ? undefined
                  : {
                      title: `Turn AI on for everyone in ${workspace.name}?`,
                      message:
                        "Notes, packets and questions your team gives to AI features go to Google or Groq, and Google may use them to improve its products. This page lists everything that is sent.",
                      confirmLabel: "Turn AI on",
                    }
              }
              onText="Saved. AI is on for everyone in this workspace."
              offText="Saved. AI is off. Everything else keeps working."
              tourHref={state === "unavailable" || progress?.aiDoneAt ? null : `/${workspaceId}/settings?tour=ai`}
              dataTour="ai-switch"
              description={
                <>
                  <p>{AI_LEAD}</p>
                  {state !== "unavailable" && <AiFeatures items={aiFeatureList(flags)} />}
                  <p className="lg-hint">This applies to everyone in the workspace. You can have AI on in one workspace you own.</p>
                </>
              }
            />
          ) : (
            <div className="lg-set-note">
              <p>
                AI is <strong>{state === "on" ? "on" : "off"}</strong> for this workspace. Only owners can change this.
              </p>
              <p className="mt-1">{AI_LEAD}</p>
              {state !== "unavailable" && <AiFeatures items={aiFeatureList(flags)} />}
            </div>
          )}
          {state !== "unavailable" && (
            <div className="lg-usage">
              <p className="lg-usage-line">
                {ai.used} of {ai.limit} AI {ai.limit === 1 ? "credit" : "credits"} used in the last {AI_WINDOW_DAYS} days.
              </p>
              <Meter value={ai.used} max={ai.limit} full={atLimit} />
              {atLimit && <p className="lg-error">AI credits are used up for now. {isOwner ? "Raise the limit below." : "Ask an owner to raise the limit."}</p>}
              {ai.breakdown.parts.length > 0 && (
                <Disclosure variant="inline" summary="See what used them">
                  <p className="lg-usage-detail">
                    That is {describeAiUsage(ai.breakdown)} {describeAiFailures(ai.breakdown.failed)} {NOT_COUNTED_NOTE} Everyone in the workspace is
                    counted. One Draft click uses two credits: one to write, one to check.
                  </p>
                </Disclosure>
              )}
            </div>
          )}
          {needMore && state !== "unavailable" && ((atLimit && ai.limit > 0) || needMore.hitRecently) && (
            <div className="lg-set-note mt-3" data-need-more>
              <p>
                <strong>Need more?</strong> Coppice&apos;s AI runs on free quotas that every club shares, which is why there are limits.
              </p>
              {needMore.answer ? (
                <p className="mt-1">
                  You answered {NEED_MORE_LABEL[needMore.answer].toLowerCase()} to paying for more AI credits. Thanks, that helps decide what to build.
                </p>
              ) : (
                <>
                  <p className="mt-1">Would your club pay a few dollars a month for more AI credits?</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {NEED_MORE_ANSWERS.map((answer) => (
                      <ActionForm
                        key={answer}
                        action={answerNeedMore}
                        submitLabel={NEED_MORE_LABEL[answer]}
                        submitAriaLabel={`${NEED_MORE_LABEL[answer]}, about paying for more AI credits`}
                        successMessage="Thanks. Your answer is saved."
                        small
                      >
                        {ids}
                        <input type="hidden" name="answer" value={answer} />
                      </ActionForm>
                    ))}
                  </div>
                  <p className="lg-hint">This only records your answer. Nothing is charged, and no one will email you.</p>
                </>
              )}
            </div>
          )}
          {isOwner && state !== "unavailable" && (
            <ActionForm
              action={updateAiSettings}
              submitLabel="Save limit"
              submitAriaLabel="Save AI credit limit"
              successMessage="Saved."
              savedNote
              className="lg-aiform lg-aiset"
              focusAfter=".lg-aiset button[type=submit]"
            >
              {ids}
              {/* The switch above saves by itself; this form only changes the limit, so it sends the switch's saved value. */}
              {ai.enabled && <input type="hidden" name="enabled" value="on" />}
              <div className="lg-setrow">
                <span className="lg-label !mb-0">Limit</span>
                <Stepper name="limit" label={`AI credits allowed per ${AI_WINDOW_DAYS} days`} defaultValue={ai.limit} min={0} max={AI_LIMIT_MAX} step={10} />
                <span>AI credits per {AI_WINDOW_DAYS} days</span>
              </div>
            </ActionForm>
          )}
          <div className="lg-set-privacy">
            <h3 className="lg-h3 mt-4">What is sent to Google and Groq</h3>
            <ul className="lg-privacy-sum">
              <li>
                Each AI feature sends only what it needs. Most go to Google&apos;s free Gemini tier, which may use it to improve Google&apos;s products;
                Smart import&apos;s free text, Ask Coppice, the Monday brief and the Time Capsule go to Groq.
              </li>
              <li>
                When Google&apos;s free daily quota runs out, a draft, a fact check, Smart import&apos;s column and duplicate steps,{" "}
                {flags.SHOW_RESEARCH_BRIEF && "the writing step of a research brief, "}Explain these numbers and the Template Lab are sent to Groq
                instead, with the same text. {researchShown ? "Packets, research pages and Scout pages never move to Groq." : "Packets never move to Groq."}
              </li>
              <li>Email addresses and phone numbers are masked first. A name in a note, a packet or a template can still reach them, so keep names out.</li>
              <li>Nothing is sent while AI is off. Agents a member connects are separate and see more: read Agent access under Connect your agents.</li>
            </ul>
            <p className="lg-hint mt-2">
              The same details are on the{" "}
              <Link href="/privacy#every-detail-by-feature" className="lg-link">
                privacy page
              </Link>
              .
            </p>
            <Disclosure variant="inline" summary="Every detail, by feature" className="lg-privacy-full">
              <h4 className="lg-privacy-h">Drafts</h4>
              <p className="max-w-[66ch]">
                Drafts pitch emails from facts your workspace has verified. AI runs on Google&apos;s free Gemini tier, which may use what
                it&apos;s sent to improve Google&apos;s products. Contact names are filled in after a draft comes back, and email addresses and
                phone numbers in US or international (+) format are masked. A name in your packet, a note or an edited draft can still reach it, so leave those out. A
                template you base a draft on is sent too, masked the same way, so keep names out of templates. A draft request carries
                your verified facts, the company&apos;s name, industry, website and stage, the contact&apos;s job title and any note you add. For a
                follow-up it also carries the date and channel of each of the last five earlier outreach entries, whether they replied and whether that reply was followed by a decline, and the
                subject of its AI draft with the names put back to placeholders.
                {" "}The fact check on a draft also sends{" "}
                {flags.SHOW_RESEARCH_BRIEF
                  ? "the research brief items someone accepted for that company (the brief's own text, written from public pages an owner approved, never the notes field itself)"
                  : "anything someone accepted earlier from that company's public pages"}{" "}
                and a summary of the company&apos;s history by board
                year: how many outreach entries and replies, and the month of any move to Committed or Declined. Never note text, names or who did what.
              </p>
              {(flags.SHOW_RESEARCH_BRIEF || flags.SHOW_PROSPECT_SCOUT) && (
                <>
                  <h4 className="lg-privacy-h">Research and Scout</h4>
                  <p className="max-w-[66ch]">
                    {flags.SHOW_RESEARCH_BRIEF && (
                      <>
                        A &ldquo;Who to contact&rdquo; brief sends Gemini only the public text and addresses of the research pages an owner approved, with email
                        addresses and phone numbers masked, plus the company&apos;s name and website and your verified facts that name a sponsorship tier or price,
                        so the brief can suggest which tier to ask for; never your notes or contacts.
                      </>
                    )}
                    {flags.SHOW_RESEARCH_BRIEF && flags.SHOW_PROSPECT_SCOUT && " "}
                    {flags.SHOW_PROSPECT_SCOUT && (
                      <>
                        Prospect Scout sends Gemini only the public text of pages an owner marked for Scout, image descriptions included, with email
                        addresses and phone numbers masked the same way, never your companies, notes or contacts.
                      </>
                    )}
                  </p>
                </>
              )}
              <h4 className="lg-privacy-h">Stats</h4>
              <p className="max-w-[66ch]">
                &ldquo;Explain these numbers&rdquo; on the stats page sends Gemini your template names and the numbers on that page (sends, replies and
                rates), never a note, a company or a contact.
              </p>
              <h4 className="lg-privacy-h">Template Lab</h4>
              <p className="max-w-[66ch]">
                The Template Lab, which proposes one-change variants of a template, sends Gemini that
                template&apos;s text, masked like a draft&apos;s, and up to 40 of your verified facts. A template with an email address or phone number in
                it is not sent: take contact details out first. Check with AI on a template sends Gemini that template&apos;s text and your
                verified facts. A template with an email address or phone number in it is not sent.
              </p>
              <h4 className="lg-privacy-h">Smart import</h4>
              <p className="max-w-[66ch]">
                Smart import, an option on the CSV importer, sends Gemini a sheet&apos;s headers only when they are plain spreadsheet words (like
                &ldquo;Last contacted&rdquo;), and otherwise their shape (like &ldquo;2 words&rdquo;), the company names and industries from columns plainly
                labeled as such (like &ldquo;Company&rdquo; or &ldquo;Industry&rdquo;), and, for up to 15 sample rows, only the shape of its other cells (like
                &ldquo;6 words, has a date&rdquo;), not their words. To spot possible duplicates it also sends Gemini the sheet&apos;s company names and the names of the
                companies already saved in this workspace, archived ones included, each cut before any note (&ldquo;Acme (ask Dana)&rdquo; is sent as
                &ldquo;Acme&rdquo;) or left out if it is only a note; with more than 600 names in all, that check is skipped. Its free-text cells, which can include
                names, go to Groq instead, with email addresses and phone numbers in US or international (+) format masked. Groq says it doesn&apos;t keep what it&apos;s sent by default, apart from logs it may hold for up to 30 days to
                look into errors or abuse.
              </p>
              <h4 className="lg-privacy-h">Ask Coppice</h4>
              <p className="max-w-[66ch]">
                Ask Coppice sends Groq your question, your last few questions in that conversation, the names of companies it just showed you, and the industry names your workspace uses,
                and Groq keeps them as described above. Notes, contacts and outreach history are not sent. Coppice looks up the answers in your workspace itself.
              </p>
              <h4 className="lg-privacy-h">Monday brief</h4>
              <p className="max-w-[66ch]">{WEEKLY_BRIEF_PRIVACY}</p>
              <h4 className="lg-privacy-h">Time Capsule</h4>
              <p className="max-w-[66ch]">{CAPSULE_PRIVACY}</p>
              <h4 className="lg-privacy-h">Agents</h4>
              <p className="max-w-[66ch]">
                An agent a member connects is separate (see Agent access under Connect your agents): what it reads, including contact names and emails, notes and the values a change replaced in the last hour,
                facts, templates and stats, goes to the company behind it, and Coppice&apos;s masking does not apply.
              </p>
            </Disclosure>
          </div>
        </Disclosure>

        <TemplatesSection
          isOwner={isOwner}
          workspaceId={workspaceId}
          templates={templates}
          factNumbers={factNumbers(facts)}
          lab={{
            aiOn,
            running: experiment?.status === "RUNNING",
            arms: experiment?.status === "RUNNING" ? Object.fromEntries(experiment.arms.map((a) => [a.templateId, a.label])) : {},
          }}
        />

        {isOwner ? (
          <Disclosure summary="Claim window" count={claimLine} data-tour="settings-claim-window" id="claim-window">
            <p className="lg-set-note">How long an officer holds a company after claiming it, before anyone else can take it.</p>
            <ActionForm
              action={updateClaimWindow}
              submitLabel="Save"
              submitAriaLabel="Save claim window"
              successMessage="Saved."
              savedNote
              className="lg-setrow lg-claimform"
              focusAfter=".lg-claimform button[type=submit]"
            >
              {ids}
              <Stepper name="days" label="Claim window in days" defaultValue={workspace.claimWindowDays} min={CLAIM_WINDOW_MIN_DAYS} max={CLAIM_WINDOW_MAX_DAYS} />
              <span>days</span>
            </ActionForm>
            <p className="lg-hint mt-2">Claims already taken keep the expiry they were given.</p>
          </Disclosure>
        ) : (
          // Laid out like the rows around it: a lock where their chevron is (it doesn't open), the
          // title, then its value and who can change it.
          <p className="lg-set-line" data-tour="settings-claim-window" id="claim-window">
            <LockIcon size={16} className="lg-set-line-icon" />
            <span className="lg-set-line-title">Claim window</span>
            <span className="lg-disc-count">{claimLine}. Only owners can change this.</span>
          </p>
        )}

        {isOwner ? (
          <Disclosure summary="Time zone" count={zoneLabel(workspace.timeZone)} id="time-zone">
            <p className="lg-set-note">
              Which day counts as today, when a follow-up is due and every time shown, for the whole workspace and its agents.
            </p>
            <TimeZoneForm workspaceId={workspaceId} value={workspace.timeZone} action={updateTimeZone} />
            <p className="lg-hint mt-2">Follow-ups keep the day they were set for.</p>
          </Disclosure>
        ) : (
          <p className="lg-set-line" id="time-zone">
            <LockIcon size={16} className="lg-set-line-icon" />
            <span className="lg-set-line-title">Time zone</span>
            <span className="lg-disc-count">{zoneLabel(workspace.timeZone)}. Only owners can change this.</span>
          </p>
        )}

        {researchShown && (isOwner || aiOn) && (
          <Disclosure
            summary="Research sources"
            count={sources.length === 0 ? "None yet" : sources.length}
            data-tour="research-sources"
            className="lg-set-wrap"
          >
            <ResearchSourcesSection
              timeZone={workspace.timeZone}
              workspaceId={workspaceId}
              sources={sources}
              isOwner={isOwner}
              aiOn={aiOn}
              scoutOn={flags.SHOW_PROSPECT_SCOUT}
              actions={{ add: addResearchSource, rename: renameResearchSource, archive: archiveResearchSource, lane: setResearchSourceLane }}
            />
          </Disclosure>
        )}

        {isOwner && (
          <Disclosure summary="Export your data" count="CSV files" id="export">
            <p className="lg-set-note">
              Each file has everything in this workspace, archived companies included, and opens in Excel or Google Sheets. Contacts and notes are
              people&apos;s details, so keep the files somewhere safe.
            </p>
            <ul className="lg-set-exports">
              {EXPORT_LINKS.map(({ what, label }) => (
                <li key={what}>
                  <a className="lg-btn" href={`/api/workspaces/${workspaceId}/export?what=${what}`}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}

        {isOwner && (
          <Disclosure summary="Workspace" count="Rename or delete" id="workspace">
            <ActionForm
              action={renameWorkspace}
              submitLabel="Rename"
              successMessage="Workspace renamed."
              savedNote
              className="lg-setrow lg-renameform"
              focusAfter=".lg-renameform button[type=submit]"
            >
              {ids}
              <div className="lg-renamefield">
                <label className="lg-label" htmlFor="set-ws-name">
                  Name
                </label>
                <input
                  id="set-ws-name"
                  name="name"
                  required
                  minLength={2}
                  maxLength={WORKSPACE_NAME_MAX}
                  defaultValue={workspace.name}
                  autoComplete="off"
                  className="lg-input"
                />
              </div>
            </ActionForm>
            <Disclosure variant="inline" summary="Danger zone" className="lg-set-danger" id="delete-workspace">
              <DeleteWorkspaceForm workspaceId={workspaceId} workspaceName={workspace.name} action={deleteWorkspace} />
            </Disclosure>
          </Disclosure>
        )}

        {!inDemo && (
          <Disclosure summary="Your account" count="Delete it" id="account">
            <DeleteAccountForm blocked={soleOwned.length > 0 ? soleOwnerMessage(soleOwned) : null} />
          </Disclosure>
        )}
      </div>
    </div>
  );
}
