import { anchorSelector, type TourStep } from "@/lib/onboarding-steps";
import { prefersReducedMotion } from "./motion-kit";
import { isEditable, scrollTarget } from "./tour-logic";

// What the onboarding tour reads from the page (tour.tsx draws the cards; tour-logic.ts holds the
// decisions that need no DOM): which real control a card points at, whether it can be seen, where
// to scroll, and whether typed-in text is waiting to be saved.

export const PHONE = "(max-width: 760px)";
export const matches = (query: string) => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;

export const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

// The collapsed <details> an element is hidden in (not counting one whose summary holds it).
// Checked directly: browsers can report a size for content inside a closed <details>.
function closedAround(el: HTMLElement): HTMLDetailsElement | null {
  const closed = el.parentElement?.closest<HTMLDetailsElement>("details:not([open])") ?? null;
  return closed && !closed.querySelector(":scope > summary")?.contains(el) ? closed : null;
}

// The first anchor on the page that can be seen (a phone tries its own first). One hidden only by
// collapsed <details> (a Settings section) is revealed by opening them.
export function pickAnchor(step: TourStep): HTMLElement | null {
  const anchors = matches(PHONE) && step.phoneAnchors ? [...step.phoneAnchors, ...step.anchors] : step.anchors;
  for (const anchor of anchors) {
    for (const el of document.querySelectorAll<HTMLElement>(anchorSelector(anchor))) {
      if (el.closest("[data-tour-card]")) continue;
      for (let closed = closedAround(el), guard = 0; closed && guard < 5; closed = closedAround(el), guard++) closed.open = true;
      if (!closedAround(el) && visible(el)) return el;
    }
  }
  return null;
}

// Inside something fixed or sticky (the tab bar, the spine, the header): scrolling won't move it.
export function pinned(el: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
    const position = getComputedStyle(node).position;
    if (position === "fixed" || position === "sticky") return true;
  }
  return false;
}

// The part of the window the control can be shown in: above the phone's sheet, or below it when
// the sheet is docked at the top; the whole window otherwise.
function phoneBand(card: HTMLElement | null, viewTop: number): { viewTop: number; viewBottom: number } {
  if (!matches(PHONE) || !card) return { viewTop, viewBottom: window.innerHeight - 8 };
  const r = card.getBoundingClientRect();
  if (card.dataset.dock === "top") return { viewTop: Math.max(viewTop, r.bottom + 8), viewBottom: window.innerHeight - 74 };
  return { viewTop, viewBottom: r.top - 8 };
}

// `within`: the control `el` is a part of (bandTarget picked the part because the whole is a little
// taller than the band). As much of the whole is shown as fits with the part still in view, so a
// card like the Time Capsule's recap keeps its heading on screen instead of centring its button.
export function scrollIntoBand(el: HTMLElement, card: HTMLElement | null, atTop = false, within?: HTMLElement) {
  if (pinned(el)) return;
  const head = document.querySelector<HTMLElement>(".lg-head");
  const headPos = head ? getComputedStyle(head).position : "";
  const viewTop = (head && (headPos === "sticky" || headPos === "fixed") ? head.getBoundingClientRect().bottom : 0) + 8;
  // On a phone the card is a sheet at the bottom: the control goes in the space above it (or below
  // it, when the sheet is docked at the top).
  const { viewTop: sheetTop, viewBottom } = phoneBand(card, viewTop);
  const r = el.getBoundingClientRect();
  let top = scrollTarget({ top: r.top, height: r.height, scrollY: window.scrollY, viewTop: sheetTop, viewBottom, atTop: atTop && !matches(PHONE) });
  if (top !== null && within && within !== el) {
    const w = within.getBoundingClientRect();
    if (w.height <= (viewBottom - sheetTop) * 1.5) {
      const wholeAtTop = Math.round(window.scrollY + w.top - sheetTop);
      const partAtBottom = Math.round(window.scrollY + r.bottom - viewBottom);
      if (top > wholeAtTop) top = Math.max(0, wholeAtTop, partAtBottom);
    }
  }
  if (top !== null) window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

// Typed-in text the person hasn't saved: the tour then won't leave the page on its own. Only
// fields people type into count; a select or a checkbox drawn on the client looks "changed" to the
// DOM even when nobody touched it.
export function hasUnsavedInput(): boolean {
  const main = document.getElementById("main");
  if (!main) return false;
  for (const field of main.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
    if (isEditable(field) && field.value !== field.defaultValue) return true;
  }
  return false;
}

// The address without ?tour=, or null when it has none. The tour takes it off with the router
// (router.replace, scroll: false). Taking it off with history.replaceState looked cheaper, but
// Next then treated the next server action's reply (Fresh leads loading on the claim card) as a
// change of page and scrolled to the top, leaving the card's ring below the fold.
export function withoutTourParam(): string | null {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("tour")) return null;
  url.searchParams.delete("tour");
  return `${url.pathname}${url.search}${url.hash}`;
}

type Ink = { top: number; left: number; width: number; height: number };

// Where the page has something on it inside `root`: the boxes of its lines of text and of its
// controls, in window coordinates, only those inside the window, at most `cap` of them. The coach
// card uses these to find a place that covers as little as it can (tour-logic.ts bestPlace).
export function inkBoxes(root: Element, cap = 1200): Ink[] {
  const out: Ink[] = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const keep = (r: DOMRect) => {
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return;
    out.push({ top: r.top, left: r.left, width: r.width, height: r.height });
  };
  for (const el of root.querySelectorAll<HTMLElement>("button, input:not([type=hidden]), textarea, select, img, svg, code, pre, .lg-btn")) {
    if (out.length >= cap) return out;
    if (el.closest("[data-tour-card], .lg-tour-ring")) continue;
    keep(el.getBoundingClientRect());
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const range = document.createRange();
  for (let node = walker.nextNode(); node && out.length < cap; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest("[data-tour-card], [hidden], script, style")) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) keep(r);
  }
  return out;
}

// What to bring into view for a card: the control itself when it fits the visible band, otherwise
// the part the card is about (a tall block's first step, Fresh leads' first Claim), so on a phone,
// where the band is short, the part that matters is never left under the sheet.
export function bandTarget(anchor: HTMLElement, spot: HTMLElement | null, card: HTMLElement | null): HTMLElement {
  if (!spot || spot === anchor) return anchor;
  const { viewTop, viewBottom } = phoneBand(card, 80);
  const band = viewBottom - viewTop;
  return anchor.getBoundingClientRect().height > band ? spot : anchor;
}
