import { anchorSelector, type TourStep } from "@/lib/onboarding-steps";
import { matches, PHONE, scrollIntoBand } from "./tour-dom";

// "Show me" on a tour card (tour.tsx): a short act-out on the real page, like a teammate leaning
// over to show you. A pointer glides from the card to the control, and the card's own demo plays:
// a follow-up picked and a note typed, search opened and a company found, a menu opened, the queue's
// rows read out. Then everything is put back the way it was, and the card's tip says what to try.
//
// It never submits, saves or claims anything: it only clicks chips and menu buttons that change
// what the page shows, and anything it types is cleared again. It never taps a button whose press
// it can't show (Claim, Draft two emails, Upload): the pointer rests on it with a caption, and an
// AI card plays the result in its own drawing instead (tour-art.tsx). It stops at once, and puts the page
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
  // A short caption beside the pointer ("Press Claim to take it"), kept inside the window.
  say(text: string | null) {
    if (!text) {
      this.bubble?.remove();
      this.bubble = null;
      return;
    }
    if (!this.bubble) {
      this.bubble = document.createElement("div");
      this.bubble.className = "lg-tour-say";
      this.bubble.setAttribute("aria-hidden", "true");
      document.body.appendChild(this.bubble);
    }
    this.bubble.textContent = text;
    const width = this.bubble.offsetWidth;
    const height = this.bubble.offsetHeight;
    const left = Math.max(8, Math.min(this.x + 18, window.innerWidth - width - 8));
    const below = this.y + 26 + height < window.innerHeight - 8;
    this.bubble.style.setProperty("left", `${Math.round(left)}px`);
    this.bubble.style.setProperty("top", `${Math.round(below ? this.y + 26 : this.y - height - 14)}px`);
  }
  bubble: HTMLElement | null = null;
  remove() {
    this.say(null);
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
  const point = async (el: HTMLElement, tap = false, nudge = false) => {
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
    const demo = step.demo === "log" && anchor.matches(anchorSelector("company-claim")) ? "point" : (step.demo ?? "point");
    const caption = step.say ?? (demo === "point" && step.demo === "log" ? "Claim it first" : null);

    if (demo === "point" || demo === "preview") {
      // Rests on the button with a caption; a preview card plays the result in its own drawing
      // meanwhile (tour.tsx), so the pointer waits for it.
      await point(spot);
      hand.say(caption);
      await wait(demo === "preview" ? 3600 : 2200, signal);
    } else if (demo === "walk") {
      // The queue: down the first few rows, saying how due each is, then onto the first Log outreach.
      const rows = [...anchor.querySelectorAll<HTMLElement>(".lg-qrow")].filter((row) => visible(row) && row.querySelector(".lg-od"));
      const picked: HTMLElement[] = [];
      const levels = ["long", "overdue", "late", "today"];
      for (const level of levels) {
        const row = rows.find((r) => r.querySelector(`.lg-od[data-level="${level}"]`) && !picked.includes(r));
        if (row && picked.length < 3) picked.push(row);
      }
      for (const row of rows) if (picked.length < 3 && !picked.includes(row)) picked.push(row);
      picked.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      for (const row of picked) {
        const mark = row.querySelector<HTMLElement>(".lg-od") ?? row;
        await point(mark);
        hot(row, true);
        undo.push(() => hot(row, false));
        const level = mark.getAttribute("data-level");
        const words = (mark.getAttribute("title") ?? mark.textContent ?? "").replace(/\s+/g, " ").trim();
        hand.say(level === "today" ? "Due today" : level === "upcoming" ? words : words ? `${words}: first in line` : null);
        await wait(1000, signal);
        hot(row, false);
      }
      const log = picked[0]?.querySelector<HTMLElement>(".lg-qlog") ?? (spot !== anchor ? spot : null);
      if (log) {
        await point(log);
        hand.say("After you email, log it here");
        await wait(1800, signal);
      }
    } else if (demo === "log") {
      const block = anchor.closest<HTMLElement>("#log-outreach") ?? document.querySelector<HTMLElement>("#log-outreach") ?? anchor;
      const radios = [...block.querySelectorAll<HTMLInputElement>('[data-tour="log-followup"] input[type="radio"]')].filter((r) => r.value !== "pick");
      const was = radios.find((r) => r.checked) ?? null;
      const other = radios.find((r) => !r.checked && r.value !== was?.value && /14|3/.test(r.value)) ?? radios.find((r) => !r.checked) ?? null;
      if (other) {
        const label = other.closest("label") ?? other.parentElement ?? other;
        await point(label as HTMLElement, true);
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
      let target = spot;
      // On a phone the stage menu must not cover the tour's sheet: a card just above the sheet,
      // whose menu opens upward for lack of room below; failing that, the sheet steps aside while
      // the menu is open, as it does for search.
      const phoneSheet = demo === "board" && card && matches(PHONE) ? card : null;
      if (phoneSheet) {
        const sheetTop = phoneSheet.getBoundingClientRect().top;
        const low = [...document.querySelectorAll<HTMLElement>(anchorSelector("slip-move"))].filter((b) => {
          const r = b.getBoundingClientRect();
          return visible(b) && r.top > 400 && r.bottom < sheetTop - 8;
        });
        if (low[0]) target = low[0];
      }
      const button = target.matches("button") ? target : (target.querySelector<HTMLElement>("button[aria-haspopup], button") ?? target);
      await point(button, true);
      if (button.getAttribute("aria-expanded") !== "true") {
        const before = new Set(document.querySelectorAll("dialog[open]"));
        button.click();
        if (phoneSheet) {
          await wait(60, signal);
          const sheetTop = phoneSheet.getBoundingClientRect().top;
          const menu = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].find((m) => visible(m));
          if (menu && menu.getBoundingClientRect().bottom > sheetTop) {
            phoneSheet.setAttribute("data-away", "");
            undo.push(() => phoneSheet.removeAttribute("data-away"));
          }
        }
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
      // Something search will find: the start of a company name on the page, or a page's name.
      const company = [...document.querySelectorAll<HTMLElement>(".lg-qopen, .lg-slip-name, .lg-qlater-name")]
        .map((el) => (el.textContent ?? "").trim())
        .find((name) => name.length >= 4);
      const query = company ? company.slice(0, Math.min(company.length, company.indexOf(" ") > 3 ? company.indexOf(" ") : 5)) : "Sett";
      await point(bar, true);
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
        await type(field, query, signal);
        // Until the company results are in (they come from the server), then long enough to read.
        for (let i = 0; i < 15 && /Searching/i.test(document.querySelector("dialog.lg-pal[open]")?.textContent ?? ""); i++) await wait(200, signal);
        // The company (or page) it found, rather than the "Filter the board" line above it.
        const hit =
          [...document.querySelectorAll<HTMLElement>('dialog.lg-pal[open] [role="option"]')].find(
            (o) => !/filter the board/i.test(o.textContent ?? "") && (o.textContent ?? "").toLowerCase().includes(query.toLowerCase()),
          ) ?? null;
        if (hit) {
          hot(hit, true);
          undo.push(() => hot(hit, false));
        }
        await wait(2000, signal);
      }
    } else if (demo === "agents") {
      // The copy button gets the tap (nothing is copied), then the deeper part opens for a moment
      // and folds away again.
      const copy = firstVisible(["agents-copy"], anchor);
      const scrolled = window.scrollY;
      // Back to the section at the end, where the card's ring is.
      undo.push(() => window.scrollTo({ top: scrolled, behavior: "smooth" }));
      if (copy) {
        await point(copy);
        hand.say("Copy this address into your assistant");
        await wait(1600, signal);
        hand.say(null);
      }
      const more = anchor.querySelector<HTMLDetailsElement>("details[data-tour='agents-more']");
      const summary = more?.querySelector<HTMLElement>("summary");
      if (more && summary) {
        const wasOpen = more.open;
        await point(summary, true);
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
        hand.say(caption);
        await wait(2000, signal);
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
        hand.say(caption);
        await wait(2000, signal);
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
