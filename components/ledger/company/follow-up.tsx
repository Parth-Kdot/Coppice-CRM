"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { setFollowUp } from "@/app/(app)/[workspaceId]/companies/actions";
import { addDays, ymdMaybeYear } from "@/lib/dates";
import { CalendarPopover } from "../date-popover";
import { ChevronDownIcon, HourglassIcon } from "../icons";
import { isLongOverdue, OverdueMark } from "../overdue";
import { useNotify } from "../providers";
import "../company.css";

// The follow-up date in a company's header. Where the viewer may change it, it is a button that opens
// the small calendar: "ask me in March" moves the date and logs nothing. The server decides
// (lib/claims.ts setFollowUp, the rule the assistants' set_follow_up uses), and a refusal puts the
// old date back. An address ending in #follow-up (the queue's "Set a follow-up") opens it.

// The server accepts a follow-up from today to a year out.
const MAX_DAYS = 365;
const daysPast = (ymd: string, today: string) => Math.round((Date.parse(today) - Date.parse(ymd)) / 86_400_000);

function When({ on, today }: { on: string; today: string }) {
  const days = daysPast(on, today);
  const date = ymdMaybeYear(on, today);
  if (days < 0) {
    return (
      <>
        <HourglassIcon sand="empty" size={15} />
        <span>
          Follow up {date} ({days === -1 ? "tomorrow" : `in ${-days} days`})
        </span>
      </>
    );
  }
  return (
    <>
      <span>Follow up {date}</span>
      {/* No dueOn: the date is already printed beside it. */}
      <OverdueMark days={days} size={15} />
      {isLongOverdue(days) && <span className="sr-only">Long overdue.</span>}
    </>
  );
}

export function FollowUpDate({ workspaceId, companyId, companyName, on, today, canEdit }: { workspaceId: string; companyId: string; companyName: string; on: string | null; today: string; canEdit: boolean }) {
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(on);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!canEdit) return;
    // A client-side arrival writes the hash a few frames after this page is drawn, with no event.
    let frames = 0;
    let raf = 0;
    const look = () => {
      if (window.location.hash === "#follow-up") {
        // Taken off the address, so a reload doesn't open the calendar again.
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
        setOpen(true);
      } else if (++frames < 60) raf = requestAnimationFrame(look);
    };
    raf = requestAnimationFrame(look);
    return () => cancelAnimationFrame(raf);
  }, [canEdit]);

  const level = shown === null ? "none" : daysPast(shown, today) < 0 ? "upcoming" : undefined;
  if (!canEdit) {
    return shown === null ? null : (
      <span className="lg-cofollow" data-level={level}>
        <When on={shown} today={today} />
      </span>
    );
  }

  // null takes the date off.
  const pick = (ymd: string | null) => {
    setOpen(false);
    button.current?.focus();
    if (ymd === shown) return;
    startTransition(async () => {
      setShown(ymd);
      const form = new FormData();
      form.set("workspaceId", workspaceId);
      form.set("companyId", companyId);
      form.set("followUpOn", ymd ?? "");
      const result = await setFollowUp(null, form);
      if (result.ok) notify(ymd === null ? "Follow-up date removed." : `Follow-up ${on === null ? "set for" : "moved to"} ${ymdMaybeYear(ymd, today)}.`);
      else notify(result.error, "error");
    });
  };

  return (
    <span className="lg-cofollow-wrap">
      <button
        ref={button}
        id="follow-up"
        type="button"
        className="lg-cofollow lg-cofollow-btn"
        data-level={level}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-disabled={pending || undefined}
        title={shown === null ? undefined : "Change the follow-up date"}
        // Pressing the button while the calendar is open must not blur it first: that would close it,
        // and the click would open it again.
        onMouseDown={(event) => open && event.preventDefault()}
        onClick={() => !pending && setOpen((v) => !v)}
      >
        {shown === null ? (
          <>
            <HourglassIcon sand="empty" size={15} />
            <span>Set a follow-up</span>
          </>
        ) : (
          <When on={shown} today={today} />
        )}
        <ChevronDownIcon size={14} />
        <span className="lg-sr">
          {shown === null ? ` for ${companyName}` : ". Change the date"}
        </span>
      </button>
      {open && (
        <CalendarPopover
          label={`Pick the follow-up day for ${companyName}`}
          value={shown ?? addDays(today, 7)}
          min={today}
          max={addDays(today, MAX_DAYS)}
          today={today}
          onPick={pick}
          onClear={shown === null ? undefined : () => pick(null)}
          onClose={(restore) => {
            setOpen(false);
            if (restore) button.current?.focus();
          }}
        />
      )}
    </span>
  );
}
