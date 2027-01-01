"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { Change, Club } from "./changes";
import { PageLink } from "./link";
import { createMarks, type Marks } from "./marks";
import "./preview.css";
import { changesOn, linkTo, linkToStop, matchesRoute, numberOf, STOPS } from "./routes";

const CLUB: Record<Club, string> = { busy: "In the busy club.", empty: "In the empty club.", samples: "In the club with samples.", demo: "In the demo club." };

// Whether the red is switched off, kept in this browser.
const KEY = "rv-off";
const listeners = new Set<() => void>();
const isOff = () => localStorage.getItem(KEY) === "1";
function setOff(off: boolean) {
  if (off) localStorage.setItem(KEY, "1");
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Where the walk is: the stop this page was opened as, the last one while the reviewer is still on that
// page, or the first stop for the page on screen. -1 on a page the walk doesn't visit.
const STOP_KEY = "rv-stop";
function stopHere(pathname: string): number {
  const sent = new URLSearchParams(location.search).get("rvstop") ?? sessionStorage.getItem(STOP_KEY);
  if (sent !== null && STOPS[Number(sent)] && matchesRoute(STOPS[Number(sent)].route, pathname)) return Number(sent);
  return STOPS.findIndex((stop) => matchesRoute(stop.route, pathname));
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

// React marks an element once it listens to it. A press before that is lost, so wait for it, but not for
// ever: a plain link or a folded section never gets the mark and works without.
async function listening(el: HTMLElement) {
  for (let tries = 0; tries < 20 && !Object.keys(el).some((key) => key.startsWith("__reactProps")); tries++) await wait(100);
}

// Chooses the practice sheet on the Import page, as if the reviewer had picked the file.
async function chooseSheet() {
  const input = document.querySelector<HTMLInputElement>("input[type=file].lg-file");
  if (!input || input.disabled) return;
  await listening(input);
  const sheet = await (await fetch("/preview-start/sample")).blob();
  const files = new DataTransfer();
  files.items.add(new File([sheet], "practice-sheet.csv", { type: "text/csv" }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

// Presses what an entry needs pressed to show itself: only things that open a panel, a menu or a dialog.
async function openSteps(change: Change) {
  for (const selector of change.click ?? []) {
    if (selector === "sheet") {
      await chooseSheet();
      continue;
    }
    for (let tries = 0; tries < 30; tries++) {
      const target = [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.checkVisibility());
      if (target) {
        await listening(target);
        target.scrollIntoView({ block: "center" });
        target.click();
        break;
      }
      await wait(100);
    }
    await wait(150);
  }
}

// The question box or card that is open over the page, if any. The browser makes everything outside it
// unpressable, so the panel moves into it for as long as it is open.
function useOpenDialog(): HTMLElement | null {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const look = () => setHost([...document.querySelectorAll<HTMLElement>("dialog:modal")].at(-1) ?? null);
    const timer = setInterval(look, 250);
    return () => clearInterval(timer);
  }, []);
  return host;
}

// Shown on top of everything when it sits in an open dialog, whose own edges would cut it off.
const onTop = (panel: HTMLElement | null) => {
  if (panel?.popover) panel.showPopover();
};

// Mounted once in the root layout, in review mode only. The red itself is drawn outside React by
// ./marks.ts; this is the panel in the corner and what it can do.
export function ReviewOverlay() {
  const pathname = usePathname();
  const layer = useRef<HTMLDivElement>(null);
  const panelStop = useRef<HTMLParagraphElement>(null);
  const marks = useRef<Marks | null>(null);
  const off = useSyncExternalStore(subscribe, isOff, () => false);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<ReadonlySet<string>>(new Set());
  const host = useOpenDialog();
  const here = useMemo(() => changesOn(pathname), [pathname]);

  useEffect(() => {
    if (!layer.current || off) return;
    const drawn = createMarks(
      layer.current,
      here.map((c) => ({ id: c.id, selector: c.selector as string, number: numberOf(c), title: c.title, detail: c.detail })),
      setFound,
    );
    marks.current = drawn;
    // "See it" on /changes: open what has to be open, then go to the entry.
    const wanted = here.find((c) => c.id === new URLSearchParams(location.search).get("rv"));
    let gone = false;
    const arrive = async (change: Change) => {
      // Pages arrive in pieces, so it may not be there yet, or its button may not be listening yet.
      for (let tries = 0; tries < 48 && !gone; tries++) {
        // Pressed again after four seconds: the first press may have come before the page was listening.
        if (change.click && tries % 16 === 0) await openSteps(change);
        if (drawn.goTo(change.id)) return;
        await wait(250);
      }
    };
    if (wanted) void arrive(wanted);
    return () => {
      gone = true;
      marks.current = null;
      drawn.stop();
    };
  }, [here, off]);

  useEffect(() => {
    const at = stopHere(pathname);
    if (at < 0) return;
    sessionStorage.setItem(STOP_KEY, String(at));
    if (panelStop.current) panelStop.current.textContent = `Stop ${at + 1} of ${STOPS.length}`;
  }, [pathname, open, host]);

  // The red stops at the panel's edge, which just moved.
  useEffect(() => marks.current?.redraw(), [open, found, host]);

  const nextPage = () => {
    const at = stopHere(pathname);
    // Off the walk (a page with nothing to see): carry on from the last stop.
    location.assign(linkToStop((at < 0 ? Number(sessionStorage.getItem(STOP_KEY) ?? -1) : at) + 1));
  };

  const show = async (change: Change) => {
    if (!marks.current?.goTo(change.id)) {
      await openSteps(change);
      // Still nothing, and it shows on another company's page or in another club: go there, once.
      const tried = new URLSearchParams(location.search).get("rv") === change.id;
      if (!marks.current?.goTo(change.id) && (change.company || change.club) && !tried) return location.assign(linkTo(change));
    }
    if (window.innerWidth < 600) setOpen(false);
  };

  // What can turn up on any page is listed here only while it is showing.
  const listed = here.filter((c) => found.has(c.id) || !c.everywhere || matchesRoute(c.route as string, pathname));
  const count = here.filter((c) => found.has(c.id)).length;
  const label = count > 0 ? `${count} ${count === 1 ? "change" : "changes"}` : listed.length > 0 ? `${listed.length} to open` : "No changes";
  // The ones showing come first.
  const ordered = [...listed.filter((c) => found.has(c.id)), ...listed.filter((c) => !found.has(c.id))];
  if (pathname === "/changes" || pathname.startsWith("/preview-start")) return null;
  const panel = (
    <aside key={host ? "dialog" : "page"} ref={onTop} popover={host ? "manual" : undefined} className="rv-panel" data-open={open || undefined} data-rv-own="" aria-label="Review: what changed">
      {open && (
        <div className="rv-panel-body">
          <p className="rv-stop" ref={panelStop} />
          {listed.length === 0 && <p>Nothing changed on this page.</p>}
          <ul>
            {ordered.map((c) => {
              const on = found.has(c.id);
              return (
                <li key={c.id} data-found={on || undefined}>
                  <button type="button" onClick={() => void show(c)} disabled={off}>
                    <span className="rv-num">{numberOf(c)}</span>
                    <span>
                      {c.title}
                      {!on && !off && <span className="rv-reach">{[c.club && CLUB[c.club], c.reach].filter(Boolean).join(" ") || "Not showing right now."}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="rv-panel-links">
            <PageLink to="/changes">Every change</PageLink> <PageLink to="/preview-start">Other clubs</PageLink>{" "}
            <button type="button" onClick={() => setOff(!off)}>
              {off ? "Show the red" : "Hide the red"}
            </button>
          </p>
        </div>
      )}
      <div className="rv-panel-bar">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {off ? "Red is hidden" : label}
        </button>
        <button type="button" onClick={nextPage} aria-label="Next page with changes">
          Next page
        </button>
      </div>
    </aside>
  );
  return (
    <>
      <div ref={layer} className="rv-layer" popover="manual" aria-hidden="true" />
      {host ? createPortal(panel, host) : panel}
    </>
  );
}
