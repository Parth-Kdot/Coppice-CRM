"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChipGroup } from "@/components/ledger/chips";
import { focusSoon } from "@/components/ledger/focus";
import { OverflowMenu, type OverflowItem } from "@/components/ledger/overflow-menu";
import { useNotify } from "@/components/ledger/providers";
import { ErrorLine } from "@/components/ledger/shared";
import { ShowMore } from "@/components/ledger/show-more";
import { CopyLabel, useCopied } from "@/components/ledger/copy-field";
import { typedTheWords } from "@/lib/format";
import { NOW_OFFICER } from "@/lib/messages";
import { roleLabel } from "@/lib/roles";
import type { ActionResult } from "@/lib/validation";
import "./company.css";
import "./danger.css";
import "./pages.css";
import "./settings.css";

// The client parts of Settings > Members: the member list with one ⋯ menu per row, the invitation
// form with "Copy invite message" (and the same Copy on every invitation still waiting), the Danger
// zone's delete form, and the helper that opens the section a link points at (#templates,
// #research-sources).

type Action<T = undefined> = (prev: ActionResult<T> | null, form: FormData) => Promise<ActionResult<T>>;

// ----- Invite -----

export type InviteResult = { email: string; renewed: boolean; until: string };

type InviteRole = "member" | "owner";

// No email is sent, so the owner gets the words to pass on: one friendly paragraph saying what
// Coppice is, where to sign in, that it must be the Google account for that exact email (any other
// account sees no invitation), and when the invitation runs out.
export function inviteMessage({ origin, email, workspaceName, role, until }: { origin: string; email: string; workspaceName: string; role: InviteRole; until: string }): string {
  const as = role === "owner" ? "an owner" : "an officer";
  return (
    `Hi! You're invited to join ${workspaceName} on Coppice as ${as}. Coppice is where our officers keep one shared list of sponsor companies, ` +
    `claim who is emailing whom, and log every follow-up so nobody double-pitches. To join, go to ${origin}/signin and sign in with Google as ${email}. ` +
    `It has to be the Google account for that exact email address, or the invitation won't show up. Then press Join next to ${workspaceName}. ` +
    `The invitation expires on ${until}.`
  );
}

// Copies the invitation message to the clipboard, with a margin note saying it worked (or what to
// tell them instead). Used after an invite and on every invitation still waiting to join.
function useCopyInvite(workspaceName: string) {
  const notify = useNotify();
  return async (invite: { email: string; role: InviteRole; until: string }): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(inviteMessage({ origin: window.location.origin, workspaceName, ...invite }));
      return true;
    } catch {
      notify(`Could not copy. Tell them to sign in at ${window.location.origin}/signin with Google as ${invite.email}, then press Join.`, "error");
      return false;
    }
  };
}

// "Copy invite" on a row of Settings > Members > Waiting to join.
export function CopyInviteButton({ email, role, until, workspaceName }: { email: string; role: InviteRole; until: string; workspaceName: string }) {
  const copy = useCopyInvite(workspaceName);
  const [copied, setCopied] = useCopied();
  // The button says "Copied"; the hidden status line tells a screen reader what to do with it.
  return (
    <>
      <button type="button" className="lg-btn lg-btn-primary lg-btn-sm" aria-label={`Copy invite message for ${email}`} onClick={async () => setCopied(await copy({ email, role, until }))}>
        <CopyLabel copied={copied}>Copy invite message</CopyLabel>
      </button>
      <span className="lg-sr" role="status">
        {copied ? `Invite message for ${email} copied. Paste it into a text or an email to them.` : ""}
      </span>
    </>
  );
}

// A plain shape check before anything is sent, in the app's own words (the browser's bubble is
// turned off with noValidate). The server checks again.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emailProblem = (value: string): string | null =>
  !value.trim() ? "Enter their Google email address." : EMAIL_SHAPE.test(value.trim()) ? null : "That doesn't look like an email address. Check for a typo.";

const SECOND_PRESS_MS = 1500;

export function InviteForm({ workspaceId, action, demo = false }: { workspaceId: string; workspaceName: string; action: Action<InviteResult>; demo?: boolean }) {
  const id = useId();
  const notify = useNotify();
  const [role, setRole] = useState<InviteRole>("member");
  // The typed address's problem, shown under the box after a press of Create invite, until it is edited.
  const [problem, setProblem] = useState<string | null>(null);
  // One short note. The new invitation appears under Waiting to join, and its row's Copy invite is the
  // one place to copy the message from, so nothing here repeats it.
  const [, formAction, pending] = useActionState(async (prev: ActionResult<InviteResult> | null, data: FormData) => {
    const result = await action(prev, data);
    // A refusal is about the address (taken, already a member, not a Google account): said under the
    // box, which keeps what was typed because the form is sent from onSubmit, not as its action.
    if (!result.ok && result.error === NOW_OFFICER) notify(result.error, "error");
    else if (!result.ok) {
      // The sign-in library's own wording, said in the app's words.
      const typed = String(data.get("email") ?? "").trim();
      setProblem(/already a member/i.test(result.error) ? `${typed || "That person"} is already in this workspace.` : result.error);
      focusSoon(`#${CSS.escape(`${id}-email`)}`);
    }
    if (result.ok) {
      created.current = Date.now();
      inviteRef.current?.reset();
      setRole("member");
      notify(
        result.data.renewed
          ? `${result.data.email} was already invited. The invite now runs until ${result.data.until}. Copy the message and send it to them.`
          : `Invite created for ${result.data.email}. Copy the message and send it to them.`,
      );
    }
    return result;
  }, null);

  const inviteRef = useRef<HTMLFormElement>(null);
  // When the last invite was created: a fast second press then finds the box it emptied.
  const created = useRef(0);
  return (
    <div className="lg-invite">
      <h3 id={`${id}-h`} className="lg-invite-h">
        Invite an officer
      </h3>
      <form
        aria-labelledby={`${id}-h`}
        ref={inviteRef}
        className="lg-inviteform"
        data-tour="invite"
        // The tour can outline this form (it adds data-tour-focus) before this part of the page has
        // hydrated, when the Invite card is the one it resumes on. That attribute is expected.
        suppressHydrationWarning
        noValidate
        onSubmit={(e) => {
          // A second press while the first is on its way does nothing (the button stays focusable).
          // In a demo copy invites are off, which the note under the form says before any press.
          if (pending || demo) return e.preventDefault();
          const email = new FormData(e.currentTarget).get("email");
          const bad = emailProblem(String(email ?? ""));
          e.preventDefault();
          if (!email && Date.now() - created.current < SECOND_PRESS_MS) return;
          if (bad) {
            setProblem(bad);
            focusSoon(`#${CSS.escape(`${id}-email`)}`);
            return;
          }
          const data = new FormData(e.currentTarget);
          startTransition(() => formAction(data));
        }}
      >
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <div>
          <label className="lg-label" htmlFor={`${id}-email`}>
            Their Google email
          </label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            required
            maxLength={254}
            placeholder="name@gmail.com"
            autoComplete="off"
            className="lg-input"
            aria-describedby={`${problem ? `${id}-err ` : ""}${id}-any${demo ? ` ${id}-help` : ""}`}
            aria-invalid={problem ? true : undefined}
            onChange={() => problem && setProblem(null)}
          />
        </div>
        {/* Right under the email box, so nobody reads "Google email" as a school address only. */}
        <div className="lg-inviteform-any">
          <ErrorLine id={`${id}-err`}>{problem}</ErrorLine>
          <p id={`${id}-any`} className="lg-hint">
            {demo
              ? "Any Google account works, school ones too."
              : "Any Google account works, school ones too. Coppice doesn't email invites, so create one and send the message yourself."}
          </p>
        </div>
        {/* A segmented control, so the chosen role never looks like a second Invite button. */}
        <ChipGroup
          legend="Role"
          name="role"
          className="lg-segmented"
          value={role}
          onChange={setRole}
          options={[
            { value: "member", label: "Officer" },
            { value: "owner", label: "Owner" },
          ]}
        />
        <button type="submit" className="lg-btn lg-btn-primary" aria-disabled={pending || demo || undefined}>
          {pending ? "Creating..." : "Create invite"}
        </button>
        {/* Its own row under the controls, so Role and Create invite line up with the email box. */}
        {demo ? (
          <div id={`${id}-help`} className="lg-inviteform-demo">
            <p className="lg-hint">Invites are off in the demo, since nothing here is kept. In your own workspace you invite each officer here.</p>
            <Link href="/signin" className="lg-btn lg-btn-sm lg-btn-primary">
              Sign in with Google to start yours
            </Link>
          </div>
        ) : null}
      </form>
    </div>
  );
}

// ----- Members -----

export type MemberRow = {
  id: string;
  name: string;
  // Only loaded for owners.
  email: string | null;
  role: "owner" | "member";
  joined: string;
  isMe: boolean;
  // Why the other owners can't demote or remove this person (the first owner), if they can't.
  locked?: string;
};

// Past this many members the list shows the first ten, "Show all", and a filter box.
const MEMBERS_SHOWN = 10;

export function MemberList({
  members,
  isOwner,
  ownerCount,
  onlyOwnerMessage,
  workspaceName,
  workspaceId,
  actions,
}: {
  members: MemberRow[];
  isOwner: boolean;
  ownerCount: number;
  onlyOwnerMessage: string;
  workspaceName: string;
  workspaceId: string;
  actions: { changeRole: Action; remove: Action; leave: Action };
}) {
  const filterId = useId();
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLowerCase();
  const matches = useMemo(
    () => (query ? members.filter((m) => m.name.toLowerCase().includes(query) || (m.email ?? "").toLowerCase().includes(query)) : members),
    [members, query],
  );
  // leaveWorkspace redirects on success, so its call can come back empty; that is a success.
  const leave = actions.leave;
  const leaveAction = useMemo<Action>(() => async (prev, form) => (await leave(prev, form)) ?? { ok: true, data: undefined }, [leave]);
  const onlyOwner = ownerCount <= 1;

  const itemsFor = (m: MemberRow): OverflowItem[] => {
    const fields = { workspaceId, memberId: m.id };
    const first = m.name.split(/\s+/)[0] || m.name;
    if (m.isMe) {
      const items: OverflowItem[] = [];
      if (isOwner) {
        items.push({
          key: "officer",
          label: "Make me an officer",
          hint: onlyOwner ? undefined : "You keep your claims; another owner stays in charge.",
          disabled: onlyOwner,
          disabledReason: onlyOwnerMessage,
          action: actions.changeRole,
          fields: { ...fields, role: "member" },
          confirmMessage: "Make yourself an officer? You can't invite people or change settings afterwards.",
          successMessage: "You are now an officer.",
        });
      }
      items.push({
        key: "leave",
        label: "Leave workspace",
        danger: true,
        disabled: isOwner && onlyOwner,
        disabledReason: onlyOwnerMessage,
        action: leaveAction,
        fields: { workspaceId },
        confirmMessage: `Leave ${workspaceName}? Your claims are released for others to take.`,
      });
      return items;
    }
    if (!isOwner) return [];
    return [
      m.role === "owner"
        ? {
            key: "officer",
            label: "Make an officer",
            // Why not stands once, at the top of the menu.
            disabled: !!m.locked,
            action: actions.changeRole,
            fields: { ...fields, role: "member" },
            confirmMessage: `Make ${first} an officer? They keep their claims, but can no longer invite people or change settings.`,
            successMessage: `${m.name} is now an officer.`,
          }
        : {
            key: "owner",
            label: "Make an owner",
            action: actions.changeRole,
            fields: { ...fields, role: "owner" },
            confirmMessage: `Make ${first} an owner? Owners can invite and remove people and change AI settings.`,
            successMessage: `${m.name} is now an owner.`,
          },
      {
        key: "remove",
        label: "Remove",
        danger: true,
        disabled: !!m.locked,
        action: actions.remove,
        fields,
        confirmMessage: `Remove ${m.name} from ${workspaceName}? Their claims are released.`,
        successMessage: `${m.name} removed.`,
        focusAfter: "#set-members",
        leaveRow: true,
      },
    ];
  };

  const row = (m: MemberRow) => {
    const items = itemsFor(m);
    return (
      <li key={m.id} className="lg-mrow" data-me={m.isMe || undefined}>
        <p className="lg-mrow-name">
          <span className="lg-trunc" title={m.name}>
            {m.name}
          </span>
          {m.isMe && <span className="lg-muted"> (you)</span>}
        </p>
        <p className="lg-mrow-meta">
          <span className="lg-badge" data-role={m.role}>
            {roleLabel(m.role)}
          </span>
          {isOwner && <span className="lg-mrow-joined">joined {m.joined}</span>}
          {m.email && (
            <span className="lg-trunc lg-mrow-email" title={m.email}>
              {m.email}
            </span>
          )}
        </p>
        <div className="lg-mrow-act">
          {items.length > 0 && <OverflowMenu label={m.isMe ? "More actions for you" : `More actions for ${m.name}`} note={m.isMe ? undefined : m.locked} items={items} />}
        </div>
      </li>
    );
  };

  const many = members.length > MEMBERS_SHOWN;
  return (
    <div className="lg-members">
      {many && (
        <div className="lg-mfilter">
          <label className="lg-sr" htmlFor={filterId}>
            Filter members
          </label>
          <input
            id={filterId}
            type="search"
            className="lg-input"
            placeholder={isOwner ? "Filter by name or email" : "Filter by name"}
            autoComplete="off"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <p className="lg-sr" role="status">
            {query ? `${matches.length} of ${members.length} members match.` : ""}
          </p>
        </div>
      )}
      {query ? (
        matches.length === 0 ? (
          <p className="lg-muted lg-mempty">No member matches &ldquo;{filter.trim()}&rdquo;.</p>
        ) : (
          <ol className="lg-mlist">{matches.map(row)}</ol>
        )
      ) : (
        <ShowMore initial={MEMBERS_SHOWN} label="members" as="ol" listClassName="lg-mlist">
          {members.map(row)}
        </ShowMore>
      )}
    </div>
  );
}

// ----- Danger zone -----

// Delete is offered only once the typed name matches, so the refusal is said before the click.
export function DeleteWorkspaceForm({ workspaceId, workspaceName, action }: { workspaceId: string; workspaceName: string; action: Action }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const notify = useNotify();
  const [state, formAction, pending] = useActionState(async (prev: ActionResult | null, data: FormData) => {
    const result = (await action(prev, data)) ?? null;
    if (result && !result.ok && result.error === NOW_OFFICER) notify(result.error, "error");
    return result;
  }, null);
  const matches = typedTheWords(typed, workspaceName);
  return (
    <form
      action={formAction}
      className="lg-deleteform"
      onSubmit={(e) => {
        if (!matches || pending) e.preventDefault();
      }}
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <p>
        Nobody can open the workspace after this, or the companies, contacts, outreach and templates in it. An owner can restore it from the workspace list for 7
        days. After that it is gone for good.
      </p>
      <div>
        <label className="lg-label" htmlFor={`${id}-name`}>
          Type <span className="lg-wrap-any">&ldquo;{workspaceName}&rdquo;</span> to confirm
        </label>
        <input
          id={`${id}-name`}
          name="confirmName"
          className="lg-input"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-describedby={`${id}-state`}
        />
      </div>
      <button type="submit" className="lg-btn lg-btn-danger" aria-disabled={!matches || pending || undefined} aria-describedby={`${id}-state`}>
        {pending ? "Deleting..." : "Delete workspace"}
      </button>
      <p id={`${id}-state`} className="lg-hint">
        {matches ? "" : "The button works once the name matches."}
      </p>
      {state && !state.ok && <ErrorLine>{state.error}</ErrorLine>}
    </form>
  );
}

// ----- Opening the section a link points at -----

// Settings' sections start closed. A link to /settings#templates (from Template stats) or
// #research-sources (from a brief) should land on that section open, so this opens every <details>
// around the target, on load and whenever the hash changes, then brings the target into view.
export function OpenFromHash() {
  const done = useRef("");
  useEffect(() => {
    const open = (named?: string) => {
      const hash = named ?? decodeURIComponent(window.location.hash.slice(1));
      if (!hash || hash === done.current) return;
      const target = document.getElementById(hash);
      if (!target) return;
      done.current = hash;
      for (let el: Element | null = target; el; el = el.parentElement) {
        if (el instanceof HTMLDetailsElement) el.open = true;
      }
      // A section that folds its main part while it is switched off (Connect your agents).
      target.querySelectorAll<HTMLDetailsElement>("details[data-open-from-hash]").forEach((el) => (el.open = true));
      // No smooth scroll: it would ignore reduced motion, and focusing scrolls the target into view.
      const summary = target instanceof HTMLDetailsElement ? target.querySelector("summary") : null;
      focusSoon(summary ?? target);
      // A client-side arrival scrolls the new page to the top after this runs, which would undo the
      // scroll that focusing did. For a few frames, bring the section back into view if it isn't.
      let settle = 0;
      const keepInView = () => {
        const top = target.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * 0.5) target.scrollIntoView({ block: "start" });
        if (++settle < 30) requestAnimationFrame(keepInView);
      };
      requestAnimationFrame(keepInView);
    };
    open();
    // Arriving by a client-side link (Find prospects' "Settings"), the router writes the new address,
    // hash included, after this page's effects have run and without a hashchange event. So look
    // again on each frame for about a second.
    let frames = 0;
    let raf = 0;
    const retry = () => {
      if (done.current || ++frames > 60) return;
      open();
      raf = requestAnimationFrame(retry);
    };
    raf = requestAnimationFrame(retry);
    const onHash = () => {
      done.current = "";
      open();
    };
    // The command palette's jump to another part of this page: no hashchange fires for it, and the
    // address may not have changed yet, so it names the part.
    const onPalette = (event: Event) => {
      done.current = "";
      open((event as CustomEvent<string>).detail);
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("lg-hash", onPalette);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("lg-hash", onPalette);
    };
  }, []);
  return null;
}
