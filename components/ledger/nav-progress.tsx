"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import "./nav-progress.css";

// A thin moss bar across the top of the screen from the moment someone taps a link to another
// page until that page arrives. On a slow connection the tap otherwise looks ignored until the
// next screen (or its loading skeleton) shows up.
//
// It starts on the tap itself (a click on any same-site link that is a real page change) and ends
// when the address changes. A safety timer clears it if the navigation never lands (an error,
// a link that turned out to be handled by the page). The bar is decoration for sighted people:
// the loading skeletons already tell screen reader users the page is on its way.

const GIVE_UP_MS = 10000;

function isPageChange(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const target = event.target as Element | null;
  const link = target?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link) return false;
  if (link.target && link.target !== "_self") return false;
  if (link.hasAttribute("download") || link.dataset.noProgress !== undefined) return false;
  let url: URL;
  try {
    url = new URL(link.href, window.location.href);
  } catch {
    return false;
  }
  if (url.origin !== window.location.origin) return false;
  // Same page (a hash jump, or the link to where we already are): nothing to wait for.
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

export function NavProgress() {
  const here = `${usePathname()}?${useSearchParams().toString()}`;
  // The address the tap left from. The bar shows while we are still there; as soon as the address
  // changes the new page (or its skeleton) is on screen and the bar goes.
  const [leaving, setLeaving] = useState<string | null>(null);
  const hereRef = useRef(here);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    hereRef.current = here;
  }, [here]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!isPageChange(event)) return;
      setLeaving(hereRef.current);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setLeaving(null), GIVE_UP_MS);
    };
    // Bubble phase on the document: runs after the page's own handlers, and a click the board's
    // drag swallowed never gets here.
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  // Arrived: forget where we left from (adjusting state while rendering, so it never flashes).
  if (leaving !== null && leaving !== here) setLeaving(null);
  const active = leaving === here;

  // The bar lives in the browser's top layer (a manual popover), raised again each time it starts,
  // so an open sheet or dialog (the phone's More sheet, which is modal) and its dimmed backdrop
  // never cover it. It stays in the top layer when idle, at zero opacity, so it can fade out.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof el.showPopover !== "function") return;
    try {
      if (active && el.matches(":popover-open")) el.hidePopover();
      if (!el.matches(":popover-open")) el.showPopover();
    } catch {
      // No popover support: the bar is an ordinary fixed line under any open dialog.
    }
  }, [active]);

  return <div ref={bar} popover="manual" className="lg-navbar" data-active={active || undefined} aria-hidden="true" />;
}
