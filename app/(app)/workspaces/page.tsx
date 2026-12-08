import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { SignOutButton } from "@/components/auth-buttons";
import { Disclosure } from "@/components/ledger/disclosure";
import { LogoMark } from "@/components/brand/logo";
import { Empty } from "@/components/ledger/shared";
import { canCreateWorkspace } from "@/lib/auth";
import { requireUser, roleLabel, type Role } from "@/lib/authz";
import { WORKSPACE_REQUEST_EMAIL, workspaceRequestHref } from "@/lib/contact";
import { prisma } from "@/lib/db";
import { WORKSPACE_NAME_MAX, WORKSPACES_SHOWN } from "@/lib/limits";
import { toRole } from "@/lib/roles";
import { listMyWorkspaces } from "@/lib/workspaces";
import { acceptInvitation, createWorkspace } from "./actions";
import "@/components/ledger/ledger.css";
import "@/components/ledger/auth.css";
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

export default async function WorkspacesPage() {
  const user = await requireUser();

  // Oldest membership first, up to WORKSPACES_SHOWN, the same cap as the header's switcher.
  const memberships = await listMyWorkspaces(user.id);

  // Only invitations addressed to this user's own verified email. Workspaces are never
  // listed or searchable, and there is no form to look up other emails.
  const invitations = user.emailVerified
    ? await prisma.invitation.findMany({
        where: { email: user.email.toLowerCase(), status: "pending", expiresAt: { gt: new Date() } },
        select: { id: true, role: true, workspace: { select: { name: true } }, user: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      })
    : [];

  const canCreate = canCreateWorkspace(user.email);
  // One workspace and nothing to decide: open it. (Someone who may create workspaces stays, so the
  // "New workspace" form is reachable.)
  if (memberships.length === 1 && invitations.length === 0 && !canCreate) redirect(`/${memberships[0].workspace.id}`);
  const nothingHere = memberships.length === 0 && invitations.length === 0;

  const createForm = (
    <div className="lg-createform">
      <ActionForm action={createWorkspace} submitLabel="Create" primary className="lg-createrow">
        <label className="lg-createfield">
          <span className="lg-label">Workspace name</span>
          <input name="name" required minLength={2} maxLength={WORKSPACE_NAME_MAX} placeholder="Your org's name" className="lg-input" autoComplete="off" />
        </label>
      </ActionForm>
    </div>
  );

  return (
    <div className="lg-wslist">
      <a className="lg-skip" href="#main">
        Skip to the page
      </a>
      <header className="lg-wshead">
        <Link href="/" className="lg-wslogo" aria-label="Coppice, home">
          <LogoMark size={40} />
          <span className="font-display text-[length:var(--fs-4)] font-medium tracking-[0.01em] text-ink">Coppice</span>
        </Link>
        <div className="lg-wsme">
          <p className="lg-wsme-name lg-trunc" title={user.email}>
            {user.name}
          </p>
          <SignOutButton />
        </div>
      </header>
      <div className="lg-double-rule" />

      <main id="main" tabIndex={-1} className="lg-wsmain lg-page-enter">
        <h1 className="lg-h1">{nothingHere ? (canCreate ? "Create your workspace" : "Welcome to Coppice") : "Your workspaces"}</h1>

        {memberships.length > 0 && (
          <>
            <p className="lg-sub">Pick a workspace.</p>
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

        {nothingHere && !canCreate && (
          <div className="lg-wsnone">
            <Empty kind="no-workspace">
              <p className="lg-empty-title">You&apos;re signed in. Next, get linked to your club&apos;s workspace.</p>
              <p className="lg-sub mt-1">
                Coppice is a shared sponsorship outreach pipeline for teams that turn over every year: one officer claims each company, and
                the history stays when the board changes.
              </p>
            </Empty>
            <ul className="lg-wspaths" aria-label="Ways in">
              <li className="lg-wspath">
                <h2 className="lg-h3">Joining your club&apos;s team?</h2>
                <p>
                  Ask your president or workspace owner to invite the Google email you just used:{" "}
                  <strong className="break-words">
                    <EmailText email={user.email} />
                  </strong>. Their invite shows up here with a Join button. Coppice doesn&apos;t email you, so check back once they say it&apos;s sent.
                </p>
                <div className="lg-wspath-acts">
                  <Link href="/workspaces" className="lg-btn" prefetch={false}>
                    Check for an invite
                  </Link>
                  <SignOutButton label="Use a different account" />
                </div>
              </li>
              <li className="lg-wspath">
                <h2 className="lg-h3">Starting a new club?</h2>
                <p>
                  New workspaces are opened by request. Send a short note with your club&apos;s name and school. Once
                  you&apos;re approved, this page lets you create the workspace, and you become its owner who invites your officers.
                </p>
                <div className="lg-wspath-acts">
                  <a href={workspaceRequestHref(user.email)} className="lg-btn lg-btn-primary">
                    Request a workspace
                  </a>
                </div>
                <p className="lg-hint">
                  Opens your mail app with a note to {WORKSPACE_REQUEST_EMAIL}, ready to fill in.
                </p>
              </li>
            </ul>
          </div>
        )}

        {canCreate &&
          (nothingHere ? (
            <section className="lg-wssect lg-wsfirst" aria-label="Create a workspace">
              <p className="lg-sub">You become its Owner. Next: import your spreadsheet and invite officers.</p>
              {createForm}
            </section>
          ) : (
            <div className="lg-wssect">
              <Disclosure variant="inline" summary="New workspace">
                <p className="lg-sub">You become its Owner. Next: import your spreadsheet and invite officers.</p>
                {createForm}
              </Disclosure>
            </div>
          ))}
      </main>
    </div>
  );
}
