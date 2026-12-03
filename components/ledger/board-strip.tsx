"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { Stage } from "@/generated/prisma/enums";
import { STAGE_LABELS } from "@/lib/stages";
import { BOARD_URL_KEY } from "./board-dom";
import { StageGlyph } from "./icons";
import { prefersReducedMotion } from "./motion-kit";

export const GROUPS: readonly (readonly Stage[])[] = [["NOT_CONTACTED"], ["CONTACTED"], ["REPLIED"], ["IN_CONVERSATION"], ["COMMITTED", "DECLINED"]];

// A column head prints the stage's own name (the same one the company page, the Move to menu and
// search use); the shared last column names both of its stages.
const groupLabel = (group: readonly Stage[]) => group.map((s) => STAGE_LABELS[s]).join(" / ");

// The column a phone was looking at is kept in the address (?stage=REPLIED), so Back from a
// company, a reload or the company page's "Board" link come back to the same column. Written with
// the browser's own history (no new page load, no new history entry).
const STAGE_PARAM = "stage";
const subscribeNothing = () => () => undefined;

// The column index the address names, or 0.
export function stageIndexFromUrl(): number {
  if (typeof window === "undefined") return 0;
  const stage = new URLSearchParams(window.location.search).get(STAGE_PARAM);
  const at = GROUPS.findIndex((group) => group.includes(stage as Stage));
  return at < 0 ? 0 : at;
}

function writeStage(index: number) {
  const url = new URL(window.location.href);
  if (index <= 0) url.searchParams.delete(STAGE_PARAM);
  else url.searchParams.set(STAGE_PARAM, GROUPS[index][0]);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  try {
    window.sessionStorage.setItem(BOARD_URL_KEY, url.pathname + url.search);
  } catch {
    // Storage blocked: the company page's link goes to the board's first column.
  }
}

// The phone's stage strip: one button per column (glyph, name, count), sticky above the columns.
// Pressing one scrolls the board to that column; the column in view is pressed (aria-pressed, from
// the first render). Hidden on wider screens, where every column shows at once.
export function BoardStrip({ scroller, counts }: { scroller: RefObject<HTMLDivElement | null>; counts: number[] }) {
  // Until the observer reports, the column the address names is the pressed one.
  const fromUrl = useSyncExternalStore(subscribeNothing, stageIndexFromUrl, () => 0);
  const [observed, setInView] = useState<number | null>(null);
  const inView = observed ?? fromUrl;
  const strip = useRef<HTMLDivElement>(null);
  // Set once the observer has reported (after the board scrolled to the column the address names,
  // board-view.tsx), so nothing is written over the address before then.
  const settled = useRef(false);

  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const cols = [...root.querySelectorAll<HTMLElement>(":scope > .lg-bcol")];
    const ratios = new Map<Element, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) ratios.set(entry.target, entry.intersectionRatio);
        let best = 0;
        cols.forEach((col, i) => {
          if ((ratios.get(col) ?? 0) > (ratios.get(cols[best]) ?? 0)) best = i;
        });
        settled.current = true;
        setInView(best);
      },
      { root, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    cols.forEach((col) => observer.observe(col));
    return () => observer.disconnect();
  }, [scroller]);

  // Only on a phone, where the strip shows: a wide screen shows every column.
  useEffect(() => {
    if (!settled.current || !strip.current || strip.current.offsetParent === null) return;
    writeStage(inView);
  }, [inView]);

  const jump = (index: number) => {
    const root = scroller.current;
    const col = root?.querySelectorAll<HTMLElement>(":scope > .lg-bcol")[index];
    if (!root || !col) return;
    root.scrollTo({ left: col.offsetLeft, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    settled.current = true;
    setInView(index);
  };

  return (
    <div ref={strip} className="lg-bstrip" role="group" aria-label="Jump to a stage" data-tour="board-strip">
      {GROUPS.map((group, i) => (
        <button
          key={group.join("-")}
          type="button"
          className="lg-bstrip-btn"
          data-strip-stages={group.join(" ")}
          aria-pressed={inView === i}
          onClick={() => jump(i)}
        >
          <StageGlyph stage={group[0]} size={15} />
          <span>{groupLabel(group)}</span>
          <span className="lg-bstrip-n">{counts[i].toLocaleString("en-US")}</span>
        </button>
      ))}
    </div>
  );
}
