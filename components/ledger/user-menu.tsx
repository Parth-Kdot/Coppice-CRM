"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { SignOutButton } from "@/components/auth-buttons";
import { shownEmail } from "@/lib/demo/display";
import { EmailText } from "./email-text";

// The account menu: who you are, your role and claim window in one muted line, switch workspace,
// sign out. It sits at the foot of the spine; on a phone the same panel opens from the account row
// at the top of the More sheet. Everything in it is real: the name and email come from the session,
// the role and claim window from the open workspace. It closes on Escape (focus back on its
// button), on a click outside, and when Tab moves focus out of it.
export type Me = { name: string; email: string; roleLabel: string | null; claimWindowDays?: number };

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

// The menu's rows, in order: its links and buttons.
const menuRows = (root: HTMLElement | null): HTMLElement[] => [...(root?.querySelectorAll<HTMLElement>(".lg-menu .lg-menu-item") ?? [])];

// "Owner": just the role. The claim window has its own line in Settings.
function roleLine(me: Me): string | null {
  return me.roleLabel;
}

export function UserMenu({ me, placement, showSwitch, extraItems }: { me: Me; placement: "spine" | "header"; showSwitch?: boolean; extraItems?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Arrow keys: ArrowDown on the button opens the menu on its first row; inside, ArrowDown and
  // ArrowUp move between the rows (wrapping), Home and End go to the first and last.
  const focusRow = useRef<"first" | "last" | null>(null);
  useEffect(() => {
    if (!open || !focusRow.current) return;
    const rows = menuRows(wrap.current);
    (focusRow.current === "first" ? rows[0] : rows[rows.length - 1])?.focus();
    focusRow.current = null;
  }, [open]);
  const onButtonKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const where = event.key === "ArrowDown" ? "first" : "last";
    if (open) {
      const rows = menuRows(wrap.current);
      (where === "first" ? rows[0] : rows[rows.length - 1])?.focus();
      return;
    }
    focusRow.current = where;
    setOpen(true);
  };
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const rows = menuRows(wrap.current);
    if (rows.length === 0) return;
    event.preventDefault();
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : event.key === "ArrowDown" ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length;
    rows[next]?.focus();
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    // Focus left for somewhere else on the page (not to nowhere, as when the window loses focus).
    if (next && !wrap.current?.contains(next)) setOpen(false);
  };

  return (
    <div className="lg-spine-user" ref={wrap} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="lg-user-btn"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        title={`${me.name}: account menu`}
        data-tour="account-menu"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKey}
      >
        {/* The initials are a picture of the person; screen readers hear the full name instead. */}
        <span aria-hidden="true">{initialsOf(me.name)}</span>
        <span className="lg-sr">{`${me.name}${me.roleLabel ? `, ${me.roleLabel}` : ""}. Account menu`}</span>
      </button>
      {open && (
        <div id={`${id}-menu`} className={`lg-menu ${placement === "spine" ? "lg-menu-spine" : "lg-menu-header"}`} onKeyDown={onMenuKey}>
          <UserMenuPanel me={me} showSwitch={showSwitch} onClose={() => setOpen(false)} extraItems={extraItems} />
        </div>
      )}
    </div>
  );
}

// Everything in the menu, without the button: used in the popover and inside the phone's More sheet.
// `extraItems` is the slot for the onboarding tours' rows (TourMenuItems below); following a link
// there closes the menu or the sheet like the other rows.
export function UserMenuPanel({
  me,
  showName = true,
  showSwitch = true,
  onClose,
  extraItems,
}: {
  me: Me;
  showName?: boolean;
  showSwitch?: boolean;
  onClose: () => void;
  extraItems?: ReactNode;
}) {
  const line = roleLine(me);
  return (
    <div>
      {showName && (
        <>
          <p className="lg-menu-name lg-wrap-any">{me.name}</p>
          <p className="lg-menu-email">
            <EmailText email={shownEmail(me.name, me.email)} />
          </p>
        </>
      )}
      {line && <p className="lg-menu-email">{line}</p>}
      <div className="lg-menu-sect">
        {extraItems && (
          // A link followed inside the slot closes the menu (Enter on a link is a click too).
          <div className="contents" onClick={(event) => (event.target as Element).closest("a") && onClose()}>
            {extraItems}
          </div>
        )}
        {showSwitch && (
          <Link href="/workspaces?list=1" className="lg-menu-item" onClick={onClose}>
            Switch workspace
          </Link>
        )}
        <SignOutButton className="lg-menu-item lg-menu-quiet" />
      </div>
    </div>
  );
}

// The onboarding tours in the account menu (desktop popover and the phone's account row): replay
// the intro tour, and the optional AI tour, marked "recommended" with a small dot until it is taken.
// The AI tour is left out while AI is off or unavailable here, since its cards would be about
// features nobody can use. Each asks for its tour with ?tour= on the current page; tour-gate.tsx
// reads it and removes it.
export function TourMenuItems({ aiOn, aiRecommended }: { aiOn: boolean; aiRecommended: boolean }) {
  const pathname = usePathname();
  return (
    <>
      <Link href={`${pathname}?tour=basics`} className="lg-menu-item" data-tour="replay-basics">
        Replay the intro tour
      </Link>
      {aiOn && (
        <Link href={`${pathname}?tour=ai`} className="lg-menu-item" data-tour="replay-ai">
          <span>
            AI tour
            {aiRecommended && <span className="lg-menu-hint"> · recommended</span>}
          </span>
          {aiRecommended && <span className="lg-menu-dot" aria-hidden="true" />}
        </Link>
      )}
    </>
  );
}
