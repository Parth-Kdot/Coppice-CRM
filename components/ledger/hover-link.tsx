"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type FocusEvent, type PointerEvent } from "react";

// A link that loads the page it leads to, data included, once someone shows they are about to open it:
// the pointer rests on it, a finger is down on it or the keyboard is on it. Until then it loads nothing.
// next/link's own default asks the server about every link in view, and each of those asks runs the
// whole workspace layout (about 55 of them each time the board opened).
//
// The short wait leaves out a pointer crossing a list on its way elsewhere, and a finger that starts
// a scroll (the browser cancels the pointer then). What was loaded stays ready after the pointer
// leaves, for as long as next.config.ts staleTimes says; `warm` itself is dropped, so a change made
// later doesn't load every link ever pointed at again.
const REST_MS = 60;

// A tap whose page hasn't arrived marks its link, so the row can stay lit until it does (on a phone
// nothing was loaded ahead, and a tap with no answer gets tapped again). In the page only meanwhile.
function Going() {
  return useLinkStatus().pending ? <i data-going hidden /> : null;
}

export function HoverLink({ children, onPointerEnter, onPointerDown, onPointerLeave, onPointerCancel, onFocus, onBlur, ...props }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [warm, setWarm] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const near = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setWarm(true), REST_MS);
  };
  const away = () => {
    window.clearTimeout(timer.current);
    setWarm(false);
  };
  return (
    <Link
      {...props}
      prefetch={warm}
      onPointerEnter={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerEnter?.(event);
        near();
      }}
      onPointerDown={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerDown?.(event);
        if (!warm) near();
      }}
      onPointerLeave={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerLeave?.(event);
        away();
      }}
      onPointerCancel={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerCancel?.(event);
        away();
      }}
      onFocus={(event: FocusEvent<HTMLAnchorElement>) => {
        onFocus?.(event);
        near();
      }}
      onBlur={(event: FocusEvent<HTMLAnchorElement>) => {
        onBlur?.(event);
        away();
      }}
    >
      {children}
      <Going />
    </Link>
  );
}
