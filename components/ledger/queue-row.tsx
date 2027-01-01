"use client";

import { useRouter } from "next/navigation";
import { createContext, useActionState, useCallback, useContext, useEffect, useMemo, useOptimistic, useRef, useState, type ReactNode } from "react";
import { claimCompany, logOutreach } from "@/app/(app)/[workspaceId]/companies/actions";
import { loadFreshLeads, type FreshRow } from "@/app/(app)/[workspaceId]/queue-actions";
import { FRESH_PAGE } from "@/lib/limits";
import type { ActionResult } from "@/lib/validation";
import { ClaimChip, type ClaimView } from "./claim-chip";
import { Disclosure } from "./disclosure";
import { DuplicateTag } from "./duplicate-tag";
import { SampleTag } from "./sample-tag";
import { focusSoon } from "./focus";
import { HoverLink } from "./hover-link";
import { ChevronRightIcon, WarningIcon } from "./icons";
import { readKeptNote } from "./kept-note";
import { LogOutreachForm } from "./log-form";
import { completeStamp, removeAway, restore, sendTo } from "./motion-kit";
import { isLongOverdue, OverdueMark } from "./overdue";
import { useNotify } from "./providers";
import "./queue.css";

// One queue row, a single ruled line: how late, the company, the latest note (wide screens only)
// and exactly one thing to do in the same right-hand slot:
//   yours    "Log outreach", which opens the short log form under the row (channel, follow-up,
//            note). Once it is saved the button is stamped and the row slides off the queue: it is
//            done until its follow-up comes round. When the claim ends is in the tooltip.
//   grabs    "Claim", which becomes "Log outreach" in the same slot once it is yours (stamped, so the
//            eye finds it), with focus moved to it so a keyboard user carries straight on
//   held     the holder's chip, read only ("Priya N."); the claim's end is in its tooltip
//   fresh    a never-contacted lead: name, industry and Claim. A company that needs an owner looks the
//            same, with its stage and date in place of the industry
// A refusal (someone claimed first) is written under the row and the page is refreshed, so the row
// shows the winner's chip instead of a Claim button that would only fail again. Refusals are kept
// in QueueProvider by company id, so the note follows the row into "Held by others".

export type QueueRowData = {
  id: string;
  name: string;
  // Calendar days past the follow-up date (negative: still ahead), or null for a fresh lead.
  days: number | null;
  // "Nov 2", the follow-up date, or null.
  dueOn: string | null;
  note: string | null;
  industry?: string | null;
  // A fresh lead's first note line, shown after the industry.
  noteLine?: string | null;
  claim: ClaimView;
  // In an open look-alike pair: a small "Possible duplicate" tag after the name.
  duplicate?: boolean;
  // From the sample sheet.
  sample?: boolean;
};

export type RowVariant = "yours" | "grabs" | "held" | "fresh";

// ----- Refusals, kept by company id for the whole queue -----

// Also the company whose "Log outreach" should take focus once it is drawn (a claim just succeeded):
// a ref, not state, read by whichever row with that id mounts or turns into "yours" next.
type Refusals = {
  get: (id: string) => string | undefined;
  set: (id: string, error: string | null) => void;
  any: (ids: string[]) => boolean;
  wantFocus: (id: string) => void;
  // True once, for the row asked for.
  takeFocus: (id: string) => boolean;
  // Today in the workspace's time zone ("2026-11-07"), from the database, for the rows' log form.
  today: string | null;
  // Just after a claim, won or lost, the row jumps to its new group and every row below it shifts, which
  // can put another company's Claim button under the pointer. For a moment the list's Claim
  // buttons ignore the pointer, so an impatient second click never claims the wrong company.
  settling: boolean;
  settle: () => void;
};
const RefusalContext = createContext<Refusals>({
  get: () => undefined,
  set: () => undefined,
  any: () => false,
  wantFocus: () => undefined,
  takeFocus: () => false,
  today: null,
  settling: false,
  settle: () => undefined,
});

// How long the Claim buttons ignore the pointer after a claim, won or lost.
const SETTLE_MS = 450;

export function QueueProvider({ today = null, children }: { today?: string | null; children: ReactNode }) {
  const [map, setMap] = useState<Record<string, string>>({});
  const focusLog = useRef<string | null>(null);
  const wantFocus = useCallback((id: string) => {
    focusLog.current = id;
  }, []);
  const takeFocus = useCallback((id: string) => {
    if (focusLog.current !== id) return false;
    focusLog.current = null;
    return true;
  }, []);
  const [settling, setSettling] = useState(false);
  const settleTimer = useRef<number | undefined>(undefined);
  const settle = useCallback(() => {
    setSettling(true);
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => setSettling(false), SETTLE_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);
  const set = useCallback((id: string, error: string | null) => {
    setMap((current) => {
      const next = { ...current };
      if (error === null) delete next[id];
      else next[id] = error;
      return next;
    });
  }, []);
  const api = useMemo<Refusals>(
    () => ({ get: (id) => map[id], set, any: (ids) => ids.some((id) => id in map), wantFocus, takeFocus, today, settling, settle }),
    [map, set, wantFocus, takeFocus, today, settling, settle],
  );
  return <RefusalContext value={api}>{children}</RefusalContext>;
}

// The refusal under a row. It takes focus when it appears where focus was lost (the Claim button
// it replaced has left the page), so a keyboard user hears it and stays in the row. The row can be
// drawn again far down the page ("Claimed by others", off screen on a phone): the reason is then
// written in the note lane too, where the person is looking.
function RefusalNote({ id, error, onDismiss }: { id: string; error: string; onDismiss: () => void }) {
  const note = useRef<HTMLDivElement>(null);
  const notify = useNotify();
  const { settle } = useContext(RefusalContext);
  const said = useRef(false);
  useEffect(() => {
    if (said.current || !note.current) return;
    said.current = true;
    // The row left its old place, so another company's Claim button may be under the pointer.
    settle();
    const { top, bottom } = note.current.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) notify(error, "error");
  }, [error, notify, settle]);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) note.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={note} className="lg-rownote" role="alert" tabIndex={-1} data-refusal-for={id}>
      <WarningIcon size={16} />
      <span className="lg-wrap-any">{error}</span>
      <button type="button" className="lg-btn lg-btn-quiet lg-btn-sm" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}

export function QueueRow({
  workspaceId,
  row,
  variant,
  windowDays,
  onClaimed,
}: {
  workspaceId: string;
  row: QueueRowData;
  variant: RowVariant;
  windowDays?: number;
  // A fresh lead's list takes the row away once it is claimed (it is under Yours then).
  onClaimed?: (id: string, li: HTMLLIElement | null, keyboard: boolean) => void;
}) {
  const notify = useNotify();
  const router = useRouter();
  const refusals = useContext(RefusalContext);
  const href = `/${workspaceId}/companies/${row.id}`;
  const companyLink = useRef<HTMLAnchorElement>(null);

  // The claim runs through the real action. What happens next is decided when it returns (not in
  // an effect), because a successful claim moves the row from "Up for grabs" to "Yours" and this
  // component is gone by the time an effect would run.
  // The row is drawn as yours at once (`claiming`); nothing can be logged on it until the server has
  // said yes, and a no puts the row back with the reason under it.
  const [claiming, showClaiming] = useOptimistic(false);
  const [state, formAction, pending] = useActionState(async (prev: ActionResult | null, data: FormData) => {
    // Read before the pressed button leaves the page.
    const keyboard = !!document.activeElement?.matches(":focus-visible");
    showClaiming(true);
    const result = await claimCompany(prev, data);
    if (result.ok) {
      refusals.settle();
      refusals.set(row.id, null);
      notify(`Claimed ${row.name}.`);
      // A fresh lead leaves its list for Yours, and its list moves focus there.
      if (onClaimed) onClaimed(row.id, rowEl.current, keyboard);
      // The "Log outreach" link in the same slot, in the Yours group once the page refreshes.
      // The row that draws it takes focus (effect below).
      else refusals.wantFocus(row.id);
    } else {
      refusals.set(row.id, result.error);
      // Someone else won: redraw the queue so the row carries their chip, not a dead Claim button.
      router.refresh();
    }
    return result;
  }, null);

  const refused = refusals.get(row.id);
  const claimedHere = state?.ok === true;
  const confirmed = variant === "yours" || claimedHere || row.claim.state === "mine";
  const mine = confirmed || claiming;
  const until = row.claim.until;
  const logLink = useRef<HTMLButtonElement>(null);
  const rowEl = useRef<HTMLLIElement>(null);
  const [logging, setLogging] = useState(false);
  const panelId = `qlog-${row.id}`;
  const canLogHere = refusals.today !== null;

  // After a save: the row slides off the queue (it isn't due any more) before the fresh queue is
  // drawn without it. Focus goes to the next row's button, or to the group's heading. A follow-up
  // set for today keeps the row due: the fresh render then brings it straight back.
  const leave = useCallback(async () => {
    const li = rowEl.current;
    if (!li) return;
    const heading = li.closest("section")?.querySelector<HTMLElement>("h2") ?? null;
    const next = li.nextElementSibling?.querySelector<HTMLElement>(".lg-qact a, .lg-qact button") ?? heading;
    if (next === heading && heading && !heading.hasAttribute("tabindex")) heading.tabIndex = -1;
    // The Log button was disabled while saving, which drops focus to <body>: move it on now.
    const active = document.activeElement;
    if (!active || active === document.body || li.contains(active)) next?.focus({ preventScroll: true });
    await removeAway(li);
    window.setTimeout(() => {
      if (li.isConnected && li.closest("ul")) restore(li);
      // The fresh queue may have dropped the whole group: focus goes to the page's heading then.
      const active = document.activeElement;
      if (!active || active === document.body) focusSoon(() => (heading?.isConnected ? heading : document.querySelector<HTMLElement>("#main h1")));
    }, 400);
  }, []);

  // Focus moves to "Log outreach" when this row is the one just claimed, unless the person has
  // already moved on (focus is somewhere other than <body> or this row).
  const { takeFocus, wantFocus } = refusals;
  useEffect(() => {
    const link = logLink.current;
    if (!confirmed || !link || !takeFocus(row.id)) return;
    // The claim is done: the new button is stamped wherever focus is.
    void completeStamp(link);
    const active = document.activeElement;
    const item = link.closest("li");
    if (active && active !== document.body && !item?.contains(active)) return;
    focusSoon(link);
    // This row may be replaced by its copy in the Yours group a moment later: if it leaves the page
    // while focus is lost, hand the focus on to that copy (cleanups run before the new row's effect).
    return () => {
      if (!link.isConnected && (!document.activeElement || document.activeElement === document.body)) wantFocus(row.id);
    };
  }, [confirmed, row.id, takeFocus, wantFocus]);

  // The Claim button the person pressed is gone: focus waits on the button that took its place.
  useEffect(() => {
    if (claiming && (!document.activeElement || document.activeElement === document.body)) logLink.current?.focus({ preventScroll: true });
  }, [claiming]);

  // Refused because someone else holds it now: the row is about to move to their group, and the
  // reason goes with it. The note typed here waits on the company's page.
  const lost = (error: string) => refusals.set(row.id, readKeptNote(row.id) ? `${error} Your note is kept on the company's page.` : error);

  let action: ReactNode;
  if (claiming && variant === "fresh") {
    action = <ClaimChip claim={{ state: "mine", holderName: null, until: null }} companyName={row.name} />;
  } else if (mine && canLogHere) {
    action = (
      <button
        ref={logLink}
        type="button"
        className="lg-btn lg-btn-sm lg-qlog"
        data-log-for={row.id}
        data-tour="queue-log"
        aria-expanded={logging}
        aria-controls={panelId}
        aria-disabled={!confirmed || undefined}
        title={until && !claimedHere ? `Yours until ${until}` : undefined}
        onClick={() => {
          if (!confirmed) return;
          const open = !logging;
          setLogging(open);
          if (open) focusSoon(`#${panelId} input[name="channel"]:checked`);
        }}
      >
        {/* While its form is open the toggle closes it, and says so (the form has its own "Log outreach"). */}
        {logging ? "Cancel" : "Log outreach"}
        <span className="lg-sr">
          {" "}
          {logging ? "logging outreach " : ""}for {row.name}
          {until && !claimedHere ? `, yours until ${until}` : ""}
        </span>
      </button>
    );
  } else if (mine) {
    action = (
      <HoverLink href={`${href}#log-outreach`} className="lg-btn lg-btn-sm lg-qlog" data-log-for={row.id} title={until && !claimedHere ? `Yours until ${until}` : undefined}>
        Log outreach
        <span className="lg-sr">
          {" "}
          for {row.name}
          {until && !claimedHere ? `, yours until ${until}` : ""}
        </span>
      </HoverLink>
    );
  } else if (row.claim.state === "theirs") {
    action = <ClaimChip claim={row.claim} companyName={row.name} />;
  } else if (refused) {
    // Lost the race and the refreshed row has not arrived yet: nothing to press.
    action = (
      <span className="lg-claimchip" data-kind="theirs">
        <span className="lg-chipbody lg-chip-theirs">Taken</span>
      </span>
    );
  } else {
    action = (
      <form action={formAction} className="lg-qclaim" data-settling={refusals.settling || undefined}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="companyId" value={row.id} />
        <ClaimChip claim={row.claim} companyName={row.name} pending={pending} windowDays={windowDays} dataTour="queue-claim" />
      </form>
    );
  }

  return (
    <li
      ref={rowEl}
      className="lg-qrow lg-rule-row"
      data-variant={variant}
      data-logging={logging || undefined}
      data-od={isLongOverdue(row.days) ? "long" : undefined}
      data-mine={mine || undefined}
    >
      <div className="lg-qgrid">
        {variant !== "fresh" && (
          <span className="lg-qtime">{row.days !== null && row.dueOn !== null && <OverdueMark days={row.days} dueOn={row.dueOn} short />}</span>
        )}
        <span className="lg-qn">
          <HoverLink ref={companyLink} href={href} className="lg-qopen" title={row.name}>
            {row.name}
            {/* Narrow screens: the latest note, one line under the name. The note column below
                says it to screen readers, so this copy is hidden from them. */}
            {(variant === "yours" || variant === "grabs") && row.note && (
              <span className="lg-qnote-line lg-quote" aria-hidden="true">
                &ldquo;{row.note}&rdquo;
              </span>
            )}
          </HoverLink>
          {row.sample && <SampleTag />}
          {row.duplicate && <DuplicateTag workspaceId={workspaceId} />}
          {variant === "fresh" && (row.industry || row.noteLine) && (
            <span className="lg-qind lg-trunc" title={[row.industry, row.noteLine].filter(Boolean).join(" · ")}>
              {[row.industry, row.noteLine].filter(Boolean).join(" · ")}
            </span>
          )}
        </span>
        {(variant === "yours" || variant === "grabs") && (
          <span className="lg-qnote lg-quote" title={row.note ?? undefined}>
            {row.note && <>&ldquo;{row.note}&rdquo;</>}
          </span>
        )}
        <span className="lg-qact">{action}</span>
      </div>

      {confirmed && logging && refusals.today && (
        <div
          id={panelId}
          className="lg-qlogpanel"
          role="group"
          aria-label={`Log outreach for ${row.name}`}
          onKeyDown={(event) => {
            // Escape closes the panel and hands focus back to its toggle. The calendar handles its
            // own Escape first (it stops the event), so Escape there only closes the calendar.
            if (event.key !== "Escape" || event.defaultPrevented) return;
            event.preventDefault();
            setLogging(false);
            focusSoon(() => logLink.current);
          }}
        >
          <LogOutreachForm workspaceId={workspaceId} companyId={row.id} action={logOutreach} today={refusals.today} compact onLogged={leave} onLost={lost} />
        </div>
      )}

      {refused && (
        <RefusalNote
          id={row.id}
          error={refused}
          onDismiss={() => {
            refusals.set(row.id, null);
            // A fresh lead that is someone else's now leaves with its sentence.
            focusSoon(() => companyLink.current ?? document.querySelector<HTMLElement>("#fresh-title"));
          }}
        />
      )}
    </li>
  );
}

// ----- Held by others: collapsed, opened by itself when it holds a row you just lost -----

export function HeldByOthers({ count, ids, children }: { count: number; ids: string[]; children: ReactNode }) {
  const refusals = useContext(RefusalContext);
  // Once opened for a lost claim it stays open (dismissing the note must not fold it away under
  // the focus); the person can still close it with its own summary.
  const [opened, setOpened] = useState(false);
  const refusedHere = refusals.any(ids);
  if (refusedHere && !opened) setOpened(true);
  return (
    <Disclosure summary="Claimed by others" count={count} id="held" className="lg-qsection" defaultOpen={refusedHere || opened}>
      {children}
    </Disclosure>
  );
}

// ----- Needs an owner: what nobody holds and someone should -----

// One click claims it, as on a fresh lead; it then flies up to Yours.
export function NeedsOwner({ workspaceId, rows, windowDays }: { workspaceId: string; rows: QueueRowData[]; windowDays?: number }) {
  const claimed = useCallback((id: string, li: HTMLLIElement | null, keyboard: boolean) => {
    const target = document.querySelector("#yours") ?? document.querySelector("#main h1");
    void sendTo(li, target).then(() => {
      const mine = () => document.querySelector<HTMLElement>(`[data-later-id="${CSS.escape(id)}"]`);
      focusSoon(() => mine() ?? document.querySelector<HTMLElement>("#main h1"), { preventScroll: !keyboard });
    });
  }, []);
  return (
    <ul className="lg-qlist" aria-labelledby="needs-owner-title">
      {rows.map((row) => (
        <QueueRow key={row.id} workspaceId={workspaceId} row={row} variant="fresh" windowDays={windowDays} onClaimed={claimed} />
      ))}
    </ul>
  );
}

// ----- Fresh leads: a client-side disclosure that loads 20 at a time when opened -----

const toRow = (r: FreshRow): QueueRowData => ({ id: r.id, name: r.name, industry: r.industry, noteLine: r.noteLine, days: null, dueOn: null, note: null, claim: r.claim, duplicate: r.duplicate, sample: r.sample });

type Listed = FreshRow & { gone?: true };

// `drawnAt`: when the server drew this page. Each newer drawing (a claim here, the freshness check, the
// tab coming back) reads the open list again too, so its rows never disagree with its count.
export function FreshLeads({ workspaceId, count, drawnAt, defaultOpen = false, windowDays }: { workspaceId: string; count: number; drawnAt: number; defaultOpen?: boolean; windowDays?: number }) {
  const refusals = useContext(RefusalContext);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Listed[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const busy = useRef(false);
  // Leads claimed here since the server last counted: taken off the count at once. The server's
  // fresh count (after the claim's refresh) replaces it.
  const [taken, setTaken] = useState<{ count: number; ids: ReadonlySet<string> }>({ count, ids: new Set() });
  if (taken.count !== count) setTaken({ count, ids: new Set() });
  const shownCount = Math.max(0, count - taken.ids.size);

  const flight = useRef<Promise<unknown> | null>(null);

  // A lead claimed here is yours now: it flies up toward Yours (where the queue lists it, the
  // latest claim first) and leaves this list. Focus goes to its line under Yours once the fresh
  // queue draws it, else stays on this list's button.
  const claimed = useCallback((id: string, li: HTMLLIElement | null, keyboard: boolean) => {
    setTaken((current) => ({ count: current.count, ids: new Set(current.ids).add(id) }));
    // A keyboard user follows the lead up to Yours; someone clicking down the list keeps their place
    // (focus still moves, but the page doesn't scroll away from the rows they were working through).
    const target = document.querySelector('#yours') ?? document.querySelector('#main h1');
    flight.current = sendTo(li, target, { focus: button.current }).then(() => {
      setRows((current) => current?.filter((r) => r.id !== id) ?? current);
      focusSoon(() => document.querySelector<HTMLElement>(`[data-later-id="${CSS.escape(id)}"]`) ?? null, { preventScroll: !keyboard });
    });
  }, []);

  const load = useCallback(
    async (offset: number, focusFirstNew: boolean) => {
      if (busy.current) return;
      busy.current = true;
      setLoading(true);
      setError(null);
      try {
        const result = await loadFreshLeads(workspaceId, offset);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setRows((current) => {
          const have = new Set((offset === 0 ? [] : (current ?? [])).map((r) => r.id));
          return [...(offset === 0 ? [] : (current ?? [])), ...result.data.rows.filter((r) => !have.has(r.id))];
        });
        setMore(result.data.more);
        if (focusFirstNew) {
          focusSoon(() => list.current?.children[offset]?.querySelector<HTMLElement>("a, button") ?? null);
        }
      } catch {
        setError("Could not load fresh leads. Try again.");
      } finally {
        busy.current = false;
        setLoading(false);
      }
    },
    [workspaceId],
  );

  // The list read again from the top, as far as it was shown, keeping what is on screen meanwhile. A row
  // it no longer lists goes too, unless a refusal stands under it ("Taken"): that one waits in its old
  // place until it is dismissed.
  const reread = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await flight.current;
      const shown = list.current?.childElementCount ?? 0;
      const fresh = new Map<string, Listed>();
      let further = true;
      for (let offset = 0; further && (offset === 0 || offset < shown); offset += FRESH_PAGE) {
        const result = await loadFreshLeads(workspaceId, offset);
        if (!result.ok) return;
        for (const r of result.data.rows) fresh.set(r.id, r);
        further = result.data.more;
      }
      setMore(further);
      setRows((current) => {
        const next = [...fresh.values()];
        (current ?? []).forEach((r, i) => !fresh.has(r.id) && next.splice(i, 0, { ...r, gone: true }));
        return next;
      });
    } catch {
      // The rows stay as they are; the next drawing tries again.
    } finally {
      busy.current = false;
    }
  }, [workspaceId]);
  const readAt = useRef(drawnAt);
  useEffect(() => {
    if (rows === null) readAt.current = drawnAt;
    if (readAt.current === drawnAt || !open) return;
    readAt.current = drawnAt;
    void reread();
  }, [drawnAt, open, rows, reread]);
  const listed = rows?.filter((r) => !r.gone || refusals.get(r.id)) ?? null;

  const show = useCallback(() => {
    setOpen(true);
    if (rows === null) void load(0, false);
  }, [rows, load]);

  // Opened from a link or the palette ("#fresh"), or from an old ?never=1 address.
  useEffect(() => {
    const open = () => {
      show();
      focusSoon(() => button.current);
    };
    const fromHash = () => {
      if (window.location.hash === "#fresh") open();
    };
    // The palette's same-page jump to "#fresh" (no hashchange fires for it).
    const fromPalette = (event: Event) => {
      if ((event as CustomEvent<string>).detail === "fresh") open();
    };
    // After the first paint, so the server's markup and the first client render agree.
    const frame = requestAnimationFrame(() => {
      if (defaultOpen) show();
      fromHash();
    });
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("lg-hash", fromPalette);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("lg-hash", fromPalette);
    };
    // Only on mount and when the hash changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panelId = "fresh-panel";
  return (
    <section id="fresh" className="lg-disc lg-qsection" data-variant="section" data-open={open} aria-labelledby="fresh-title">
      <button
        ref={button}
        id="fresh-title"
        type="button"
        className="lg-disc-summary"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <ChevronRightIcon size={16} className="lg-disc-chev" />
        <span className="lg-disc-title">Fresh leads</span>
        <span className="lg-disc-count">{shownCount.toLocaleString("en-US")}</span>
      </button>
      <div id={panelId} className="lg-disc-body" hidden={!open}>
        <p className="lg-muted lg-qhint">Never contacted, and nobody holds them yet. Claim one and it moves up to Yours.</p>
        {listed !== null && listed.length > 0 && (
          <ul ref={list} className="lg-qlist" aria-label="Fresh leads">
            {listed.map((r) => (
              <QueueRow key={r.id} workspaceId={workspaceId} row={toRow(r)} variant="fresh" windowDays={windowDays} onClaimed={claimed} />
            ))}
          </ul>
        )}
        {listed !== null && listed.length === 0 && !loading && <p className="lg-muted">No fresh leads right now.</p>}
        {loading && (
          <p className="lg-muted" role="status">
            Loading...
          </p>
        )}
        {error && (
          <p className="lg-error" role="alert">
            <WarningIcon size={16} />
            <span>{error}</span>
          </p>
        )}
        {listed !== null && !loading && more && (
          <p className="lg-morelink">
            <button type="button" className="lg-linkbtn" onClick={() => void load(listed.length, true)}>
              Show 20 more
            </button>
          </p>
        )}
        {listed !== null && !more && listed.length >= 100 && shownCount > listed.length && (
          <p className="lg-morelink lg-muted">
            Showing {listed.length} of {shownCount.toLocaleString("en-US")}.{" "}
            <HoverLink href={`/${workspaceId}/board`} className="lg-link">
              See them all on the board
            </HoverLink>
          </p>
        )}
      </div>
    </section>
  );
}
