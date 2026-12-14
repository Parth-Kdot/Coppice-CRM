"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type TouchEvent } from "react";
import { CloseIcon } from "../icons";
import { celebrate, preloadMotion } from "../motion-kit";
import { CapsuleStamp } from "./stamp";
import { swipeFor, turnFor } from "./turn";
import type { RecapPage } from "./recap-pages";
import { RecapVizView } from "./recap-viz";

// "Your year in Coppice": a run of story cards in a modal dialog, like a year-end recap from a
// music app but in the ledger's ink. Each card has its own colour, a big serif figure that counts
// up, a line, and a small picture of the numbers. Next and Back buttons, the arrow keys (and Home
// and End), a swipe or a tap on either side of the card, and story bars along the top. Pages never
// turn on their own. The last page celebrates once with the motion kit; reduced motion plays no
// entrance, no count and no celebration, and every page is still one press away.

export function RecapReader({ pages, label, primary }: { pages: RecapPage[]; label: string; primary: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (open && el && !el.open) el.showModal();
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={`lg-btn lg-cap-yearbtn ${primary ? "lg-btn-primary" : ""}`}
        aria-haspopup="dialog"
        data-tour="capsule-recap"
        onClick={() => {
          preloadMotion();
          setOpen(true);
        }}
      >
        Open your year
      </button>
      <dialog
        ref={dialog}
        className="lg-cap-recap"
        aria-label="Your year in Coppice"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {open && <Pages pages={pages} label={label} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function Pages({ pages, label, onClose }: { pages: RecapPage[]; label: string; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const count = pages.length;
  const page = pages[index];
  const last = index === count - 1;
  const stamp = useRef<HTMLDivElement>(null);
  const celebrated = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const primaryButton = useRef<HTMLButtonElement>(null);

  const go = (to: number) => setIndex(Math.min(count - 1, Math.max(0, to)));

  // The first control takes focus, so the keyboard works at once and the dialog's own first focus
  // (the close button) isn't where a person starts.
  useEffect(() => {
    primaryButton.current?.focus({ preventScroll: true });
  }, []);

  // Keeps focus on the main button as it turns into Close on the last page, and catches it when
  // Back goes away on the first page, so focus never drops out of the dialog.
  useEffect(() => {
    if (last || index === 0) {
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected || last) primaryButton.current?.focus({ preventScroll: true });
    }
  }, [last, index]);

  // The big finish, once, on the last page.
  useEffect(() => {
    if (page.kind !== "close" || celebrated.current) return;
    celebrated.current = true;
    void celebrate(stamp.current, { mark: stamp.current?.querySelector("[data-mark]") });
  }, [page.kind]);

  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    const turn = turnFor(event);
    if (!turn) return;
    event.preventDefault();
    go(turn === "next" ? index + 1 : turn === "back" ? index - 1 : turn === "first" ? 0 : count - 1);
  };
  const onTouchStart = (event: TouchEvent) => {
    const t = event.touches[0];
    touch.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = touch.current;
    const t = event.changedTouches[0];
    touch.current = null;
    if (!start || !t) return;
    const turn = swipeFor(t.clientX - start.x, t.clientY - start.y);
    if (turn) go(turn === "next" ? index + 1 : index - 1);
  };

  // A tap on the left third of the card goes back, anywhere else on the card goes on, like a story.
  // Only bare taps count: a press on a link, a button or the list text is left alone.
  const onTap = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button, a")) return;
    const box = event.currentTarget.getBoundingClientRect();
    go(event.clientX - box.left < box.width / 3 ? index - 1 : index + 1);
  };

  const withStamp = page.kind === "cover" || page.kind === "close";
  return (
    <div className="lg-cap-sheet" onKeyDown={onKey} data-kind={page.kind} data-theme={page.theme}>
      <span className="lg-cap-orb" data-orb="a" aria-hidden="true" />
      <span className="lg-cap-orb" data-orb="b" aria-hidden="true" />
      <div className="lg-cap-top">
        {count > 1 ? (
          <>
            <span className="lg-cap-pips" aria-hidden="true">
              {pages.map((p, i) => (
                <span key={p.key} data-state={i < index ? "done" : i === index ? "now" : undefined} />
              ))}
            </span>
            <span className="lg-cap-count lg-num">
              {index + 1} of {count}
            </span>
          </>
        ) : (
          <span className="lg-cap-count" />
        )}
        <button type="button" className="lg-btn lg-btn-sm lg-cap-close" onClick={onClose} aria-label="Close your year">
          <CloseIcon size={16} />
          <span>Close</span>
        </button>
      </div>

      <div className="lg-cap-body" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onClick={onTap}>
        <section
          key={page.key}
          className="lg-cap-page"
          data-viz={page.viz?.type}
          role="group"
          aria-roledescription="page"
          aria-label={count > 1 ? `Page ${index + 1} of ${count}` : "Your year"}
          aria-live="polite"
          aria-atomic="true"
        >
          <p className="lg-cap-kicker lg-cap-rise">{page.kicker}</p>
          {withStamp && (
            <div className="lg-cap-stampwrap" ref={page.kind === "close" ? stamp : undefined}>
              <CapsuleStamp label={label} />
            </div>
          )}
          <p className="lg-cap-value" data-word={page.word || undefined}>
            <CountUp value={page.value} />
          </p>
          <p className="lg-cap-line lg-cap-rise">{page.line}</p>
          {page.viz && (
            <div className="lg-cap-viz" data-type={page.viz.type}>
              <RecapVizView viz={page.viz} />
            </div>
          )}
          {page.note && <p className="lg-cap-note lg-cap-rise">{page.note}</p>}
        </section>
      </div>

      <div className="lg-cap-nav">
        {index > 0 ? (
          <button type="button" className="lg-cap-back" onClick={() => go(index - 1)}>
            Back
          </button>
        ) : (
          <span className="lg-cap-back lg-cap-hold" aria-hidden="true">
            Back
          </span>
        )}
        {last ? (
          <button ref={primaryButton} type="button" className="lg-btn lg-btn-primary" onClick={onClose}>
            Close
          </button>
        ) : (
          <button ref={primaryButton} type="button" className="lg-btn lg-btn-primary" onClick={() => go(index + 1)}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}

// A whole number (or a percent) counts up from zero when its page opens, the way a year-end recap
// lands its big figure. Screen readers get the final value at once; the counting copy is hidden from
// them. Words, and everything under reduced motion, show as they are.
const COUNT_MS = 900;
const NUMBER = /^(\d[\d,]*)(%?)$/;

function CountUp({ value }: { value: string }) {
  const match = NUMBER.exec(value);
  const target = match ? Number(match[1].replace(/,/g, "")) : null;
  const suffix = match?.[2] ?? "";
  // The reader only draws once it is open in the browser, so window is there to ask.
  const [counts] = useState(() => target !== null && target > 0 && typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [shown, setShown] = useState<string>(counts ? `0${suffix}` : value);

  useEffect(() => {
    if (!counts || target === null) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(`${Math.round(target * eased).toLocaleString("en-US")}${suffix}`);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // The page remounts per card, so value and target are fixed for this instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (target === null) return <span className="lg-cap-rise">{value}</span>;
  return (
    <>
      <span aria-hidden="true" className="lg-cap-rise">
        {shown}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
