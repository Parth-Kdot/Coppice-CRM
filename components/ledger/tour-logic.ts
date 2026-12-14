import { placePopover, type Rect } from "./popover";

// The onboarding tour's decisions that need no DOM, so they are tested directly
// (tests/onboarding-steps.test.ts): where the coach card goes, whether the tour may open by itself,
// and how far to scroll so the highlighted control is in view.

export type Box = { top: number; left: number; width: number; height: number };

export type CardPlace = { place: "beside"; left: number; top: number } | { place: "dock" | "center" | "sheet" };

// Desktop: beside the control (under it, or above when there is no room), never over it. A control
// taller than about half the screen (the queue, the board) keeps the card docked in the corner, and
// so does a card with no control on the page (a drawing, the done card): centred, it would sit on
// the very things it describes, like the first-run checklist's buttons. Phone: always the bottom
// sheet (CSS).
export function placeCard({
  anchor,
  card,
  viewport,
  phone,
}: {
  anchor: Box | null;
  card: { width: number; height: number };
  viewport: { width: number; height: number };
  phone: boolean;
}): CardPlace {
  if (phone) return { place: "sheet" };
  if (!anchor) return { place: "dock" };
  if (anchor.height > viewport.height * 0.45 || anchor.width > viewport.width * 0.7) return { place: "dock" };
  const rect: Rect = { top: anchor.top, left: anchor.left, right: anchor.left + anchor.width, bottom: anchor.top + anchor.height };
  const p = placePopover({ anchor: rect, width: card.width, height: card.height, viewportWidth: viewport.width, viewportHeight: viewport.height, align: "left", gap: 14, margin: 16 });
  // Neither side has room for the whole card: it would cover the control.
  if (p.maxHeight < card.height) return { place: "dock" };
  return { place: "beside", left: p.left, top: p.top };
}

// The tour opens by itself only on a full page load, and only when nothing is in the way: no
// dialog is open and no text field has focus. Otherwise it waits as the small Resume pill.
export function autoOpenView({ editableFocused, dialogOpen }: { editableFocused: boolean; dialogOpen: boolean }): "card" | "pill" {
  return editableFocused || dialogOpen ? "pill" : "card";
}

const TEXT_INPUTS = new Set(["text", "search", "email", "url", "tel", "number", "password", "date", "datetime-local", "month", "time", "week"]);

// Whether an element is somewhere a person types (the tour never takes focus from one).
export function isEditable(el: { tagName: string; type?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  return tag === "INPUT" && TEXT_INPUTS.has((el.type || "text").toLowerCase());
}

// Where to scroll so a control sits in the visible band [viewTop, viewBottom] (window coordinates),
// centred when it fits; null when it is already in view. `atTop`: its top at the band's top instead,
// so what follows it on the page is in view too and the card's corner holds the less important end
// of the page (the company page: the log form at the top, its contacts above the card).
export function scrollTarget({
  top,
  height,
  scrollY,
  viewTop,
  viewBottom,
  atTop = false,
}: {
  top: number;
  height: number;
  scrollY: number;
  viewTop: number;
  viewBottom: number;
  atTop?: boolean;
}): number | null {
  if (atTop) return Math.abs(top - viewTop) <= 4 ? null : Math.max(0, Math.round(scrollY + top - viewTop));
  if (top >= viewTop && top + height <= viewBottom) return null;
  const band = Math.max(0, viewBottom - viewTop);
  const offset = height >= band ? viewTop : viewTop + (band - height) / 2;
  return Math.max(0, Math.round(scrollY + top - offset));
}

// A coach card's spot over a big control (the queue, the agents block, a whole form): the place in
// the window where the card covers the least of what matters. Every candidate position on a coarse
// grid is scored by how much of each obstacle it would cover, times the obstacle's weight (the
// button the card is about counts most, the control's own text next, the rest of the page a
// little), plus a small pull toward the control and toward the bottom right corner, where people
// expect the card. The card stays where it is unless somewhere else is clearly better, so it
// doesn't hop as the page scrolls.
export type Obstacle = { box: Box; weight: number };

export function bestPlace({
  bounds,
  card,
  obstacles,
  near,
  current,
  step = 24,
}: {
  // The part of the window the card may use (below the header, right of the sidebar).
  bounds: { left: number; top: number; right: number; bottom: number };
  card: { width: number; height: number };
  obstacles: readonly Obstacle[];
  // The control's box: closer is a little better.
  near: Box | null;
  current?: { left: number; top: number } | null;
  step?: number;
}): { left: number; top: number; cost: number; covered: number } {
  const maxLeft = Math.max(bounds.left, bounds.right - card.width);
  const maxTop = Math.max(bounds.top, bounds.bottom - card.height);
  const lefts: number[] = [];
  const tops: number[] = [];
  for (let x = bounds.left; x < maxLeft; x += step) lefts.push(x);
  lefts.push(maxLeft);
  for (let y = bounds.top; y < maxTop; y += step) tops.push(y);
  tops.push(maxTop);

  const score = (left: number, top: number) => {
    const right = left + card.width;
    const bottom = top + card.height;
    let covered = 0;
    let weighted = 0;
    for (const { box, weight } of obstacles) {
      const w = Math.min(right, box.left + box.width) - Math.max(left, box.left);
      if (w <= 0) continue;
      const h = Math.min(bottom, box.top + box.height) - Math.max(top, box.top);
      if (h <= 0) continue;
      weighted += w * h * weight;
      if (weight >= 1) covered += w * h;
    }
    const cx = left + card.width / 2;
    const cy = top + card.height / 2;
    const toNear = near ? Math.hypot(Math.max(near.left - cx, 0, cx - (near.left + near.width)), Math.max(near.top - cy, 0, cy - (near.top + near.height))) : 0;
    const toCorner = maxLeft - left + (maxTop - top);
    return { cost: weighted + toNear * 6 + toCorner * 3, covered };
  };

  let best = { left: maxLeft, top: maxTop, ...score(maxLeft, maxTop) };
  for (const top of tops) {
    for (const left of lefts) {
      const s = score(left, top);
      if (s.cost < best.cost) best = { left, top, ...s };
    }
  }
  if (current) {
    const left = Math.min(Math.max(current.left, bounds.left), maxLeft);
    const top = Math.min(Math.max(current.top, bounds.top), maxTop);
    const stay = score(left, top);
    // Within about a 40px square of covered text of the best: stay put.
    if (stay.cost <= best.cost + 1600) return { left, top, ...stay };
  }
  return best;
}
