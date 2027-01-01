import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { SignOutButton } from "@/components/auth-buttons";
import { DeleteAccountForm } from "@/components/ledger/delete-account";
import { Disclosure } from "@/components/ledger/disclosure";
import { BrowserZoneField } from "@/components/ledger/time-zone-field";
import { UnloggedNote } from "@/components/lost-access";
import { LogoMark } from "@/components/brand/logo";
import { soleOwnerMessage, soleOwnerOf } from "@/lib/account";
import { requireUser, roleLabel, type Role } from "@/lib/authz";
import { isDemoEmail, shownEmail } from "@/lib/demo/display";
import { prisma } from "@/lib/db";
import { WORKSPACE_NAME_MAX, WORKSPACES_SHOWN } from "@/lib/limits";
import { toRole } from "@/lib/roles";
import { createRefusal } from "@/lib/workspace-rules";
import { deletedWorkspace, listMyWorkspaces, listRestorable } from "@/lib/workspaces";
import { acceptInvitation, createWorkspace, restoreWorkspace } from "./actions";
import "@/components/ledger/ledger.css";
import "@/components/ledger/auth.css";
import "./welcome.css";
import { EmailText } from "@/components/ledger/email-text";

export const metadata: Metadata = { title: "Your workspaces" };

// What a role means, in one line, for someone deciding whether to join.
const ROLE_LINE: Record<Role, string> = {
  member: "Officers claim companies and log outreach.",
  owner: "Owners also invite people and change settings.",
};

// Two letters for a workspace's thumbnail: "Riverbend Robotics Club" is "RR".
function initials(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const [first = "?", second] = words;
  const letters = second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2);
  return letters.toUpperCase();
}

const RestoreForm = ({ id, name }: { id: string; name: string }) => (
  <ActionForm action={restoreWorkspace} submitLabel="Restore" submitAriaLabel={`Restore ${name}`}>
    <input type="hidden" name="workspaceId" value={id} />
  </ActionForm>
);

// "?list=1" is how the links inside the app ask for this list, so someone with one workspace can
// still reach the New workspace form. Without it, one workspace and nothing to decide opens it.
export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<{ list?: string | string[]; deleted?: string | string[]; company?: string | string[] }> }) {
  const user = await requireUser();
  const { list, deleted, company } = await searchParams;
  // The old address of a deleted workspace leads here (lib/authz.ts requireMemberPage).
  const gone = typeof deleted === "string" ? await deletedWorkspace(user.id, deleted) : null;

  const [memberships, invitations] = await Promise.all([
    // Oldest membership first, up to WORKSPACES_SHOWN, the same cap as the header's switcher.
    listMyWorkspaces(user.id),
    // Only invitations addressed to this user's own verified email. Workspaces are never
    // listed or searchable, and there is no form to look up other emails.
    user.emailVerified
      ? prisma.invitation.findMany({
          where: { email: user.email.toLowerCase(), status: "pending", expiresAt: { gt: new Date() }, workspace: { deletedAt: null } },
          select: { id: true, role: true, workspace: { select: { name: true } }, user: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
        })
      : [],
  ]);

  // One workspace and nothing to decide: open it.
  if (memberships.length === 1 && invitations.length === 0 && !list && !gone) redirect(`/${memberships[0].workspace.id}`);
  // Anyone may create a workspace until they own as many as one person may (lib/workspace-rules.ts).
  const [createBlocked, soleOwned, deletedOnes] = await Promise.all([createRefusal(user), soleOwnerOf(user.id), listRestorable(user.id)]);
  const canCreate = createBlocked === null;
  // The one the notice at the top is about is not listed again.
  const restorable = deletedOnes.filter((w) => w.id !== gone?.id);
  const nothingHere = !gone && memberships.length === 0 && invitations.length === 0 && restorable.length === 0;

  const createForm = (
    <div className="lg-createform">
      <ActionForm action={createWorkspace} submitLabel="Create workspace" primary className="lg-createrow">
        <label className="lg-createfield">
          <span className="lg-label">Club or team name</span>
          <input name="name" required minLength={2} maxLength={WORKSPACE_NAME_MAX} placeholder="e.g. Riverbend Robotics Club" className="lg-input" autoComplete="off" />
        </label>
        <BrowserZoneField />
      </ActionForm>
    </div>
  );

  return (
    <div className="lg-wslist">
      <a className="lg-skip" href="#main">
        Skip to content
      </a>
      <header className="lg-wshead">
        <Link href="/" className="lg-wslogo" aria-label="Coppice, home">
          <LogoMark size={40} />
          <span className="font-display text-[length:var(--fs-4)] font-medium tracking-[0.01em] text-ink">Coppice</span>
        </Link>
        <div className="lg-wsme">
          <p className="lg-wsme-name lg-trunc" title={shownEmail(user.name, user.email)}>
            {user.name}
          </p>
          <SignOutButton />
        </div>
      </header>
      <div className="lg-double-rule" />

      <main id="main" tabIndex={-1} className={`lg-wsmain lg-page-enter${nothingHere ? " lg-welcome-main" : ""}`}>
        <h1 className={nothingHere ? "lg-h1 lg-welcome-title" : "lg-h1"}>{nothingHere ? "Welcome to Coppice" : "Your workspaces"}</h1>

        {gone && (
          <section className="lg-wsgone" aria-labelledby="ws-gone">
            <h2 id="ws-gone" className="lg-h3 lg-wrap-any">
              {gone.name} was deleted on {gone.deletedOn}
            </h2>
            <p>{gone.isOwner ? `You can restore it until ${gone.until}, with everything in it.` : `An owner of it can restore it until ${gone.until}, with everything in it.`}</p>
            {typeof company === "string" && <UnloggedNote companyId={company} />}
            {gone.isOwner && <RestoreForm id={gone.id} name={gone.name} />}
          </section>
        )}

        {memberships.length > 0 && (
          <>
            <p className="lg-sub">Open your workspace or start a new one.</p>
            <ul className="lg-wscards" aria-label="Your workspaces">
              {memberships.map(({ role, workspace }) => (
                <li key={workspace.id}>
                  <Link href={`/${workspace.id}`} className="lg-wscard">
                    <span className="lg-wsinit" aria-hidden="true">
                      {initials(workspace.name)}
                    </span>
                    <span className="lg-wscard-text">
                      <span className="lg-wscard-name">{workspace.name}</span>
                      <span className="lg-wscard-role">{roleLabel(toRole(role))}</span>
                    </span>
                    <span className="lg-wscard-open" aria-hidden="true">
                      Open
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {memberships.length === WORKSPACES_SHOWN && <p className="lg-hint mt-3">Showing your first {WORKSPACES_SHOWN} workspaces.</p>}
          </>
        )}

        {restorable.length > 0 && (
          <section className="lg-wssect" data-part="deleted" aria-labelledby="ws-deleted">
            <h2 id="ws-deleted" className="lg-h2">
              Deleted workspaces
            </h2>
            <ul className="lg-invites">
              {restorable.map((w) => (
                <li key={w.id}>
                  <div className="lg-invites-text">
                    <p className="lg-wrap-any">
                      <strong>{w.name}</strong>
                    </p>
                    <p className="lg-hint">
                      Deleted {w.deletedOn}. After {w.until} it is gone for good, with everything in it.
                    </p>
                  </div>
                  <RestoreForm id={w.id} name={w.name} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {invitations.length > 0 && (
          <section className="lg-wssect" aria-labelledby="ws-invites">
            <h2 id="ws-invites" className="lg-h2">
              Invitations
            </h2>
            <ul className="lg-invites">
              {invitations.map((invite) => {
                const role = toRole(invite.role ?? "member");
                return (
                  <li key={invite.id}>
                    <div className="lg-invites-text">
                      <p className="lg-wrap-any">
                        <strong>{invite.workspace.name}</strong> · invited by {invite.user.name} as {roleLabel(role)}
                      </p>
                      <p className="lg-hint">{ROLE_LINE[role]}</p>
                    </div>
                    <ActionForm action={acceptInvitation} submitLabel="Join" submitAriaLabel={`Join ${invite.workspace.name}`} primary>
                      <input type="hidden" name="invitationId" value={invite.id} />
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {nothingHere && (
          <div className="lg-welcome">
            <p className="lg-welcome-lead">
              Coppice keeps your club&apos;s sponsor outreach in one place: every company, who is talking to it, and when it is due a follow-up.
            </p>
            <section className="lg-welcome-card" aria-labelledby="welcome-create">
              {canCreate ? (
                <>
                  <h2 id="welcome-create" className="lg-h3 lg-welcome-h">
                    Start your club&apos;s workspace
                  </h2>
                  <ActionForm action={createWorkspace} submitLabel="Create workspace" primary className="lg-createrow lg-welcome-form">
                    <label className="lg-createfield">
                      <span className="lg-label">Club or team name</span>
                      <input name="name" autoFocus required minLength={2} maxLength={WORKSPACE_NAME_MAX} placeholder="e.g. Riverbend Robotics Club" className="lg-input" autoComplete="off" />
                    </label>
                    <BrowserZoneField />
                  </ActionForm>
                  <p className="lg-hint lg-welcome-after">
                    You&apos;ll be its Owner. Next you bring in your sponsor list (or try it with sample companies) and invite your officers.
                  </p>
                </>
              ) : (
                <>
                  <h2 id="welcome-create" className="lg-h3 lg-welcome-h">
                    Starting a new club?
                  </h2>
                  <p>{createBlocked}</p>
                </>
              )}
            </section>
            <section className="lg-welcome-join" aria-labelledby="welcome-join">
              <h2 id="welcome-join" className="lg-h3">
                Joining your club&apos;s team instead?
              </h2>
              <p>
                Ask your president or workspace owner to invite the Google email you just used:{" "}
                {/* Whole on one line where there is room; on a phone it may break once, after the @. */}
                <strong className="hidden whitespace-nowrap sm:inline">{user.email}</strong>
                <strong className="break-words sm:hidden">
                  <EmailText email={user.email} />
                </strong>. Their invite shows up here with a Join button. Coppice doesn&apos;t email you, so check back once they say it&apos;s sent.
              </p>
              <div className="lg-wspath-acts">
                <Link href="/workspaces" className="lg-btn" prefetch={false}>
                  Refresh to check for an invite
                </Link>
                <SignOutButton label="Use a different account" />
              </div>
            </section>
          </div>
        )}

        {!nothingHere && (
          <div className="lg-wssect">
            <Disclosure variant="inline" summary="New workspace">
              {canCreate ? (
                <>
                  <p className="lg-sub">You&apos;ll be its Owner and can invite your officers next.</p>
                  {createForm}
                </>
              ) : (
                <p className="lg-sub">{createBlocked}</p>
              )}
            </Disclosure>
          </div>
        )}

        {!isDemoEmail(user.email) && (
          <div className="lg-wssect" data-part="account">
            <Disclosure variant="inline" summary="Delete my account">
              <DeleteAccountForm waiting={restorable.length > 0 || gone?.isOwner} blocked={soleOwned.length > 0 ? soleOwnerMessage(soleOwned) : null} />
            </Disclosure>
          </div>
        )}
      </main>
    </div>
  );
}
