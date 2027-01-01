"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Change, Club } from "./changes";
import { PageLink } from "./link";
import { createMarks, type Marks } from "./marks";
import "./preview.css";
import { changesOn, linkTo, linkToStop, matchesRoute, numberOf, STOPS } from "./routes";

const CLUB: Record<Club, string> = { busy: "In the busy club.", empty: "In the empty club.", demo: "In the demo club." };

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

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

// Presses what an entry needs pressed to show itself: only things that open a panel, a menu or a dialog.
async function openSteps(change: Change) {
  for (const selector of change.click ?? []) {
    for (let tries = 0; tries < 30; tries++) {
      const target = [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.checkVisibility());
      if (target) {
        target.scrollIntoView({ block: "center" });
        target.click();
        break;
      }
      await wait(100);
    }
    await wait(150);
  }
}

// Mounted once in the root layout, in review mode only. The red itself is drawn outside React by
// ./marks.ts; this is the panel in the corner and what it can do.
export function ReviewOverlay() {
  const pathname = usePathname();
  const layer = useRef<HTMLDivElement>(null);
  const marks = useRef<Marks | null>(null);
  const off = useSyncExternalStore(subscribe, isOff, () => false);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<ReadonlySet<string>>(new Set());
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
      for (let tries = 0; tries < 20 && !gone; tries++) {
        if (drawn.goTo(change.id)) return;
        if (tries % 5 === 0) await openSteps(change);
        else await wait(250);
      }
    };
    if (wanted) void arrive(wanted);
    return () => {
      gone = true;
      marks.current = null;
      drawn.stop();
    };
  }, [here, off]);

  // The red stops at the panel's edge, which just moved.
  useEffect(() => marks.current?.redraw(), [open, found]);

  const nextPage = () => {
    // Where the walk is: the stop it was sent to, or the page on screen.
    const sent = new URLSearchParams(location.search).get("rvstop");
    const at = sent !== null && here.length > 0 ? Number(sent) : STOPS.findIndex((route) => matchesRoute(route, pathname));
    location.assign(linkToStop(at + 1));
  };

  const show = async (change: Change) => {
    if (!marks.current?.goTo(change.id)) {
      await openSteps(change);
      // Still nothing, and it is on another company's page: go to that one.
      if (!marks.current?.goTo(change.id) && change.company) return location.assign(linkTo(change));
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
  return (
    <>
      <div ref={layer} className="rv-layer" popover="manual" aria-hidden="true" />
      <aside className="rv-panel" data-open={open || undefined} data-rv-own="" aria-label="Review: what changed">
        {open && (
          <div className="rv-panel-body">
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
    </>
  );
}
