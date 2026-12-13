import { anchorSelector, type TourStep } from "@/lib/onboarding-steps";
import { matches, PHONE, scrollIntoBand } from "./tour-dom";

// "Show me" on a tour card (tour.tsx): a short act-out on the real page, like a teammate leaning
// over to show you. A pointer glides from the card to the control and taps it, and the card's own
// demo plays: a follow-up picked and a note typed, search opened and "Ask Coppice" typed, a menu
// opened. Then everything is put back the way it was, and the card's tip says what to try.
//
// It never submits, saves or claims anything: it only clicks chips and menu buttons that change
// what the page shows, and anything it types is cleared again. It stops at once, and puts the page
// back, when the signal is aborted: the person clicks or types anywhere, moves to another card,
// hides the tour, or presses Show me again. Under reduced motion there is no pointer and no typing:
// the control is pulsed once, and that is all.
//
// Positions go through the CSSOM (style.setProperty), which the strict style policy allows.

export type DemoRun = {
  step: TourStep;
  anchor: HTMLElement;
  // Where the pointer starts: the card's Show me button.
  from: HTMLElement | null;
  signal: AbortSignal;
  reduced: boolean;
};

class Stopped extends Error {}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        reject(new Stopped());
      },
      { once: true },
    );
  });

function visible(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && !el.closest("[hidden]");
}

function firstVisible(selectors: string[], within?: Element): HTMLElement | null {
  for (const selector of selectors) {
    const root = within ?? document;
    for (const el of root.querySelectorAll(anchorSelector(selector))) {
      if (!el.closest("[data-tour-card]") && visible(el)) return el;
    }
  }
  return null;
}

// The control the pointer goes to: the card's spot, else the main button inside the highlight.
export function spotOf(step: TourStep, anchor: HTMLElement): HTMLElement {
  if (step.spot) {
    const inside = firstVisible(step.spot, anchor);
    const anywhere = inside ?? firstVisible(step.spot);
    if (anywhere) return anywhere;
  }
  if (anchor.matches("button, a[href], input, textarea, select")) return anchor;
  return firstVisible([".lg-btn-primary:not(:disabled)", "label.lg-btn", "button.lg-btn:not(:disabled)", "button:not(:disabled)", "input:not([type=hidden]):not(:disabled)", "a[href]"], anchor) ?? anchor;
}

// The spot and every control like it inside the highlight (each Claim button in Fresh leads).
export function spotsOf(step: TourStep, anchor: HTMLElement): HTMLElement[] {
  const first = spotOf(step, anchor);
  for (const selector of step.spot ?? []) {
    const all = [...anchor.querySelectorAll<HTMLElement>(anchorSelector(selector))].filter((el) => !el.closest("[data-tour-card]") && visible(el));
    if (all.includes(first)) return all;
  }
  if (first !== anchor) return [first];
  // No one button: what the control shows (its labels, fields and lines of text) stands in, so the
  // card can be kept off the part of a wide control that has something on it.
  return [...anchor.querySelectorAll<HTMLElement>("label, button, input:not([type=hidden]), textarea, select, a[href], h2, h3, p")]
    .filter((el) => visible(el))
    .slice(0, 60);
}

// Sets a field the way typing does, so React's onChange sees it.
function setValue(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function center(el: Element) {
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 };
}

// The hand: a small arrow pointer drawn over the page, with a ring where it taps.
class Pointer {
  el: HTMLElement;
  x = 0;
  y = 0;
  constructor(from: { x: number; y: number }) {
    this.el = document.createElement("div");
    this.el.className = "lg-tour-pointer";
    this.el.setAttribute("aria-hidden", "true");
    this.el.innerHTML =
      '<svg width="22" height="24" viewBox="0 0 22 24" fill="none"><path d="M3 2.5 18.5 13l-7 1.4-3.9 6.4L3 2.5Z" fill="#fbf8f1" stroke="#1f1b14" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(this.el);
    this.at(from);
  }
  at({ x, y }: { x: number; y: number }) {
    this.x = x;
    this.y = y;
    this.el.style.setProperty("left", `${Math.round(x)}px`);
    this.el.style.setProperty("top", `${Math.round(y)}px`);
  }
  async glide(to: Element, signal: AbortSignal) {
    const target = center(to);
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const ms = Math.min(900, Math.max(450, Math.hypot(dx, dy) * 0.9));
    const move = this.el.animate([{ transform: "translate(0, 0)" }, { transform: `translate(${dx}px, ${dy}px)` }], {
      duration: ms,
      easing: "cubic-bezier(.45,.05,.2,1)",
      fill: "forwards",
    });
    try {
      await wait(ms, signal);
    } finally {
      move.cancel();
      this.at(target);
    }
  }
  async tap(signal: AbortSignal) {
    const ring = document.createElement("span");
    ring.className = "lg-tour-tap";
    ring.setAttribute("aria-hidden", "true");
    ring.style.setProperty("left", `${Math.round(this.x)}px`);
    ring.style.setProperty("top", `${Math.round(this.y)}px`);
    document.body.appendChild(ring);
    this.el.animate([{ transform: "scale(1)" }, { transform: "scale(0.82)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
    try {
      await wait(260, signal);
    } finally {
      window.setTimeout(() => ring.remove(), 600);
    }
  }
  remove() {
    const el = this.el;
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }).finished.then(
      () => el.remove(),
      () => el.remove(),
    );
  }
}

// A control the pointer is on gets a soft moss glow (data-tour-hot, tour.css), like a hover.
function hot(el: HTMLElement | null | undefined, on: boolean) {
  if (!el) return;
  if (on) el.setAttribute("data-tour-hot", "");
  else el.removeAttribute("data-tour-hot");
}

async function type(field: HTMLInputElement | HTMLTextAreaElement, text: string, signal: AbortSignal) {
  for (let i = 1; i <= text.length; i++) {
    setValue(field, text.slice(0, i));
    await wait(text[i - 1] === " " ? 70 : 38, signal);
  }
}

function escapeKey(target: EventTarget | null) {
  (target ?? document).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
}

// Runs the card's demo. Resolves with the control it was about (for focus), or null when stopped.
export async function runDemo({ step, anchor, from, signal, reduced }: DemoRun): Promise<HTMLElement | null> {
  const undo: (() => void)[] = [];
  const spot = spotOf(step, anchor);
  if (reduced) return spot;

  const start = from ? center(from) : { x: window.innerWidth - 80, y: window.innerHeight - 80 };
  const hand = new Pointer(start);
  undo.push(() => hand.remove());
  const card = from?.closest<HTMLElement>("[data-tour-card]") ?? null;
  // `nudge`: scroll only as far as it takes to show the control at the edge of the view, so what
  // sits above it stays in view (Ask Coppice's suggested questions above its box).
  const point = async (el: HTMLElement, tap = true, nudge = false) => {
    // Into view first, above the card when the card is a sheet over the page's foot (a phone).
    const r = el.getBoundingClientRect();
    const bottom = card && matches(PHONE) ? card.getBoundingClientRect().top - 8 : window.innerHeight - 8;
    if (r.top < 60 || r.bottom > bottom) {
      if (nudge && r.bottom > bottom && r.height < bottom - 60) window.scrollBy({ top: r.bottom - bottom + 12, behavior: "smooth" });
      else scrollIntoBand(el, card);
      await wait(380, signal);
    }
    // The ring already marks the whole control; a part of it gets its own glow.
    if (el !== anchor) {
      hot(el, true);
      undo.push(() => hot(el, false));
    }
    await hand.glide(el, signal);
    if (tap) await hand.tap(signal);
  };

  try {
    // The log card before the company is claimed points at the claim banner's button instead.
    const demo = step.demo === "log" && anchor.matches(anchorSelector("company-claim")) ? "press" : (step.demo ?? "press");

    if (demo === "press" || demo === "claim") {
      await point(spot);
      await wait(700, signal);
    } else if (demo === "log") {
      const block = anchor.closest<HTMLElement>("#log-outreach") ?? document.querySelector<HTMLElement>("#log-outreach") ?? anchor;
      const radios = [...block.querySelectorAll<HTMLInputElement>('[data-tour="log-followup"] input[type="radio"]')].filter((r) => r.value !== "pick");
      const was = radios.find((r) => r.checked) ?? null;
      const other = radios.find((r) => !r.checked && r.value !== was?.value && /14|3/.test(r.value)) ?? radios.find((r) => !r.checked) ?? null;
      if (other) {
        const label = other.closest("label") ?? other.parentElement ?? other;
        await point(label as HTMLElement);
        other.click();
        if (was) undo.push(() => was.click());
        await wait(900, signal);
      }
      const note = block.querySelector<HTMLTextAreaElement>("textarea");
      if (note && !note.value) {
        await point(note, false);
        undo.push(() => setValue(note, ""));
        await type(note, "Sent our packet and the race schedule.", signal);
        await wait(1100, signal);
      }
    } else if (demo === "board" || demo === "add") {
      const button = spot.matches("button") ? spot : (spot.querySelector<HTMLElement>("button[aria-haspopup], button") ?? spot);
      await point(button);
      if (button.getAttribute("aria-expanded") !== "true") {
        const before = new Set(document.querySelectorAll("dialog[open]"));
        button.click();
        undo.push(() => {
          // A sheet it opened (the phone's Add sheet) is closed by its own Close button.
          for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
            if (before.has(dialog) || dialog.closest("[data-tour-card]")) continue;
            const close = [...dialog.querySelectorAll<HTMLElement>("button")].find(
              (b) => /^close$/i.test(b.textContent?.trim() ?? "") || /^close/i.test(b.getAttribute("aria-label") ?? ""),
            );
            if (close) close.click();
            else dialog.close();
          }
          // A menu: Escape, handled on the next render; one that ignored it is closed by its button.
          if (button.getAttribute("aria-expanded") !== "true") return;
          escapeKey(document.activeElement);
          window.setTimeout(() => {
            if (button.getAttribute("aria-expanded") === "true") button.click();
          }, 120);
        });
      }
      await wait(1700, signal);
    } else if (demo === "search") {
      const bar = spot.matches("button") ? spot : (spot.querySelector<HTMLElement>("button") ?? spot);
      await point(bar);
      // Search opens over everything: the card steps aside while it is open, so its words don't
      // show through behind the search box.
      card?.setAttribute("data-away", "");
      undo.push(() => card?.removeAttribute("data-away"));
      bar.click();
      undo.push(() => {
        document.querySelector<HTMLElement>("dialog.lg-pal[open] .lg-pal-close, dialog.lg-pal[open] .lg-pal-cancel")?.click();
      });
      await wait(450, signal);
      const field = document.querySelector<HTMLInputElement>("dialog.lg-pal[open] .lg-pal-input");
      if (field) {
        await type(field, "Ask Coppice", signal);
        await wait(1800, signal);
      }
    } else if (demo === "agents") {
      // The copy button gets the tap (nothing is copied), then the deeper part opens for a moment
      // and folds away again.
      const copy = firstVisible(["agents-copy"], anchor);
      if (copy) {
        await point(copy);
        await wait(900, signal);
      }
      const more = anchor.querySelector<HTMLDetailsElement>("details[data-tour='agents-more']");
      const summary = more?.querySelector<HTMLElement>("summary");
      if (more && summary) {
        const wasOpen = more.open;
        await point(summary);
        more.open = true;
        if (!wasOpen) undo.push(() => (more.open = false));
        await wait(450, signal);
        const facts = more.querySelector<HTMLElement>(".lg-agents-facts");
        if (facts) {
          scrollIntoBand(facts, card);
          await wait(2800, signal);
        }
      }
    } else if (demo === "check") {
      // A draft's own check when there is one; otherwise the card's drawing of a flagged line.
      const art = card?.querySelector<HTMLElement>('.lg-tour-art[data-art="check"]') ?? null;
      const inDraft = anchor.matches(".lg-claimcheck") ? firstVisible(["mark", "[data-flag]", "li", "p"], anchor) : null;
      const flag = inDraft ?? art?.querySelector<HTMLElement>(".lg-tour-art-flag") ?? null;
      if (flag) {
        await point(flag, false);
        if (art && !inDraft) {
          art.removeAttribute("data-live");
          void art.offsetWidth;
          art.setAttribute("data-live", "");
          undo.push(() => art.removeAttribute("data-live"));
        } else hot(flag, true);
        undo.push(() => hot(flag, false));
        await wait(2600, signal);
      } else {
        await point(spot);
        await wait(700, signal);
      }
    } else if (demo === "invite" || demo === "ask") {
      const field = spot.matches("input, textarea")
        ? (spot as HTMLInputElement)
        : (anchor.querySelector<HTMLInputElement>('input[type="email"], input[type="text"], textarea') ?? null);
      if (field && !field.value && !field.readOnly) {
        await point(field, false, true);
        undo.push(() => setValue(field, ""));
        await type(field, demo === "invite" ? "alex.rivera@gmail.com" : "Which companies replied but have no follow-up?", signal);
        await wait(1500, signal);
      } else {
        await point(spot);
        await wait(700, signal);
      }
    }
    return spot;
  } catch (error) {
    if (error instanceof Stopped) return null;
    throw error;
  } finally {
    for (const fn of undo.reverse()) {
      try {
        fn();
      } catch {
        // Putting the page back is best effort: a control that is gone needs nothing undone.
      }
    }
  }
}
