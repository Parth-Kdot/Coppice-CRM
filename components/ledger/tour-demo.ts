import { anchorSelector, type TourStep } from "@/lib/onboarding-steps";
import { matches, PHONE, scrollIntoBand } from "./tour-dom";

// "Show me" on a tour card (tour.tsx): a short act-out on the real page, like a teammate leaning
// over to show you. A pointer glides from the card to the control and does the real thing where
// that leaves nothing behind: a follow-up picked and a note typed, search opened and a company found,
// a stage menu opened and the card shown moving, the Add form filled in and stopped by the duplicate
// check. In a demo copy (`live`) the AI cards press the real AI buttons too, since the demo's AI is
// scripted, free and instant: two real drafts and their fact check, a real Ask Coppice answer, the
// real explanation of the stats. In a real workspace those stop short of spending credits or
// claiming a company: the pointer rests on the button with a caption.
//
// Everything it opens is closed and everything it types is cleared when it ends; what an AI button
// made in a demo copy (drafts, an answer) stays, since that is the result to look at. While a result
// shows, the card is asked to move off it (the "lg-tour-replace" event; tour.tsx). It stops at once,
// and puts the page back, when the signal is aborted: the person clicks or types anywhere, moves to
// another card, hides the tour, or presses Show me again. Under reduced motion it does the same
// things with nothing moving: the pointer jumps instead of gliding, typed text appears at once,
// scrolls jump, and the board's card copy appears in its new column instead of flying there.
//
// Positions go through the CSSOM (style.setProperty), which the strict style policy allows.

export type DemoRun = {
  step: TourStep;
  anchor: HTMLElement;
  // Where the pointer starts: the card's Show me button.
  from: HTMLElement | null;
  signal: AbortSignal;
  reduced: boolean;
  // A demo copy: the AI buttons and the duplicate check may really be pressed.
  live: boolean;
};

class Stopped extends Error {}

// Reduced motion, for the run in progress: nothing glides, types or flies.
let calm = false;
const smooth = (): ScrollBehavior => (calm ? "auto" : "smooth");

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
    if (calm) {
      this.at(target);
      await wait(120, signal);
      return;
    }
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
    if (!calm) this.el.animate([{ transform: "scale(1)" }, { transform: "scale(0.82)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
    try {
      await wait(260, signal);
    } finally {
      window.setTimeout(() => ring.remove(), 600);
    }
  }
  // Into the top layer, over a modal that opened meanwhile (the year's recap): a manual popover
  // shown after the modal sits above it.
  raised = false;
  raise() {
    this.raised = true;
    for (const el of [this.el, this.bubble]) {
      if (!el || typeof el.showPopover !== "function") continue;
      el.setAttribute("popover", "manual");
      try {
        if (el.matches(":popover-open")) el.hidePopover();
        el.showPopover();
      } catch {
        // Not supported: it stays under the modal, which is still readable.
      }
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
      if (this.raised) this.raise();
    }
    this.bubble.textContent = text;
    const width = this.bubble.offsetWidth;
    const height = this.bubble.offsetHeight;
    const below = this.y + 26 + height < window.innerHeight - 8;
    const top = below ? this.y + 26 : this.y - height - 14;
    let left = Math.max(8, Math.min(this.x + 18, window.innerWidth - width - 8));
    // The caption never sits on the tour card: it moves to the pointer's other side instead.
    const card = document.querySelector("[data-tour-card]:not([data-away])")?.getBoundingClientRect();
    const hits = (x: number) =>
      !!card && card.width > 0 && x < card.right && x + width > card.left && top < card.bottom && top + height > card.top;
    if (hits(left)) {
      const other = Math.max(8, this.x - width - 6);
      if (!hits(other)) left = other;
    }
    this.bubble.style.setProperty("left", `${Math.round(left)}px`);
    this.bubble.style.setProperty("top", `${Math.round(top)}px`);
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
  if (calm) {
    setValue(field, text);
    await wait(300, signal);
    return;
  }
  for (let i = 1; i <= text.length; i++) {
    setValue(field, text.slice(0, i));
    await wait(text[i - 1] === " " ? 70 : 38, signal);
  }
}

function escapeKey(target: EventTarget | null) {
  (target ?? document).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
}


// Polls until `find` returns something (or the time is up): a result arriving from the server.
async function until<T>(find: () => T | null | undefined, ms: number, signal: AbortSignal, every = 150): Promise<T | null> {
  const end = Date.now() + ms;
  for (;;) {
    const found = find();
    if (found) return found;
    if (Date.now() > end) return null;
    await wait(every, signal);
  }
}

// Asks the card to place itself again, now that a result is on the page (tour.tsx keeps it off the
// step's `keep` list and off the control).
const replace = () => window.dispatchEvent(new Event("lg-tour-replace"));

const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

// Runs the card's demo. Resolves with the control it was about (for focus), or null when stopped.
export async function runDemo({ step, anchor, from, signal, reduced, live }: DemoRun): Promise<HTMLElement | null> {
  const undo: (() => void)[] = [];
  const spot = spotOf(step, anchor);
  calm = reduced;

  const start = from ? center(from) : { x: window.innerWidth - 80, y: window.innerHeight - 80 };
  const hand = new Pointer(start);
  undo.push(() => hand.remove());
  const card = from?.closest<HTMLElement>("[data-tour-card]") ?? null;
  const phone = matches(PHONE);
  // The visible band for a result: above the phone's sheet, or the whole window.
  const bandBottom = () => (card && phone && card.dataset.dock !== "top" ? card.getBoundingClientRect().top - 8 : window.innerHeight - 8);
  const bandTop = () => {
    const head = document.querySelector<HTMLElement>(".lg-head");
    const pos = head ? getComputedStyle(head).position : "";
    const below = head && (pos === "sticky" || pos === "fixed") ? head.getBoundingClientRect().bottom : 0;
    const sheet = card && phone && card.dataset.dock === "top" ? card.getBoundingClientRect().bottom : 0;
    return Math.max(below, sheet, 0) + 8;
  };
  // `nudge`: scroll only as far as it takes to show the control at the edge of the view, so what
  // sits above it stays in view (Ask Coppice's suggested questions above its box).
  const point = async (el: HTMLElement, tap = false, nudge = false) => {
    // Into view first, in the band the card leaves free (above the sheet on a phone).
    const r = el.getBoundingClientRect();
    const bottom = bandBottom();
    if (r.top < bandTop() || r.bottom > bottom) {
      if (nudge && r.bottom > bottom && r.height < bottom - 60) window.scrollBy({ top: r.bottom - bottom + 12, behavior: smooth() });
      else scrollIntoBand(el, card);
      await wait(420, signal);
    }
    // The ring already marks the whole control; a part of it gets its own glow.
    if (el !== anchor) {
      hot(el, true);
      undo.push(() => hot(el, false));
    }
    await hand.glide(el, signal);
    if (tap) await hand.tap(signal);
  };
  // A result arrived: bring it into view (above the sheet on a phone), move the card off it, and
  // point at it with a caption.
  const show = async (el: HTMLElement, caption: string | null, ms: number) => {
    scrollIntoBand(el, card);
    replace();
    await wait(480, signal);
    await point(el);
    hand.say(caption);
    await wait(ms, signal);
    hand.say(null);
  };
  const rest = async (el: HTMLElement, caption: string | null, ms = 2200) => {
    await point(el);
    hand.say(caption);
    await wait(ms, signal);
  };

  try {
    // The log card before the company is claimed points at the claim banner's button instead.
    const demo = step.demo === "log" && anchor.matches(anchorSelector("company-claim")) ? "point" : (step.demo ?? "point");
    const caption = step.say ?? (demo === "point" && step.demo === "log" ? "Claim it first" : null);

    if (demo === "point" || demo === "preview") {
      // Rests on the button with a caption; a preview card plays its drawing meanwhile (tour.tsx).
      await rest(spot, caption, demo === "preview" ? 3600 : 2200);
    } else if (demo === "smart") {
      // The real importer with the sample sheet in it: nothing is saved until Import is pressed.
      const sample = firstVisible(["import-sample"]);
      if (sample) {
        await point(sample, true);
        sample.click();
        hand.say("Loading a sample sheet");
      }
      const rows = await until(() => document.querySelector<HTMLDetailsElement>("details.lg-impnote"), 8000, signal);
      hand.say(null);
      let cell: HTMLElement | null = null;
      if (rows) {
        if (!rows.open) {
          rows.open = true;
          undo.push(() => (rows.open = false));
        }
        await wait(250, signal);
        // A note from the middle of the rows, centred, so nothing pinned at the top (the import's
        // summary bar) sits over it.
        const notes = [...rows.querySelectorAll<HTMLElement>("td.lg-cellnote")].filter((el) => visible(el) && text(el));
        cell = notes[Math.min(2, notes.length - 1)] ?? null;
        if (cell) {
          cell.scrollIntoView({ block: "center", behavior: smooth() });
          replace();
          await wait(500, signal);
          await point(cell);
          hand.say("Notes, as people really write them");
          await wait(2400, signal);
          hand.say(null);
        }
      }
      // Smart import's own switch, where it is offered (AI on, your own workspace).
      const entry = await until(() => firstVisible(["smart-switch"]), 1500, signal);
      if (entry) {
        const fold = entry.querySelector<HTMLDetailsElement>("details");
        if (fold && !fold.open) {
          fold.open = true;
          undo.push(() => (fold.open = false));
        }
        await show(entry, "Smart import reads stages and dates out of them", 2800);
      } else if (cell) {
        hand.say(live ? "In your own workspace, Smart import reads stages and dates out of these" : "With AI on, Smart import reads stages and dates out of these");
        await wait(2800, signal);
        hand.say(null);
      } else {
        await rest(spot, caption);
      }
    } else if (demo === "claim") {
      const button = spot.matches("button") ? (spot as HTMLButtonElement) : spot.querySelector<HTMLButtonElement>("button");
      if (!live || !button || button.getAttribute("aria-disabled") === "true") {
        await rest(spot, caption);
      } else {
        await point(button, true);
        button.click();
        hand.say("Claimed. It moves up to Yours");
        await wait(2600, signal);
      }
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
        hand.say(level === "today" ? "Due today" : level === "upcoming" ? words : words ? (row === rows[0] ? `${words}: first in line` : words) : null);
        await wait(1000, signal);
        hot(row, false);
      }
      const log = picked[0]?.querySelector<HTMLElement>(".lg-qlog") ?? (spot !== anchor ? spot : null);
      if (log) await rest(log, "After you email, log it here", 1800);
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
        hand.say("When it comes back to your queue");
        await wait(1100, signal);
        hand.say(null);
      }
      const note = block.querySelector<HTMLTextAreaElement>("textarea");
      if (note && !note.value) {
        await point(note, false);
        undo.push(() => setValue(note, ""));
        await type(note, "Sent our packet and the race schedule.", signal);
        await wait(700, signal);
      }
      const submit = block.querySelector<HTMLElement>('button[type="submit"]');
      if (submit) await rest(submit, "Then press Log outreach", 1600);
    } else if (demo === "board") {
      await boardDemo();
    } else if (demo === "add") {
      await addDemo();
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
      hand.raise();
      const field = document.querySelector<HTMLInputElement>("dialog.lg-pal[open] .lg-pal-input");
      if (field) {
        await hand.glide(field, signal);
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
          await hand.glide(hit, signal);
          hand.say(phone ? "Tap it to open it" : "Enter opens it");
        }
        await wait(2000, signal);
      }
    } else if (demo === "agents") {
      // What an agent does here: the example chat, then the deeper part, opened for a moment.
      const scrolled = window.scrollY;
      // Back to the section at the end, where the card's ring is.
      undo.push(() => window.scrollTo({ top: scrolled, behavior: smooth() }));
      const ask = firstVisible([".lg-agents-ask"]);
      const reply = firstVisible([".lg-agents-reply"]);
      if (ask) await rest(ask, "Ask in plain words", 1500);
      if (reply) await rest(reply, "It answers from your queue", 1900);
      hand.say(null);
      const more = document.querySelector<HTMLDetailsElement>("details[data-tour='agents-more']");
      const summary = more?.querySelector<HTMLElement>("summary");
      if (more && summary) {
        const wasOpen = more.open;
        await point(summary, true);
        more.open = true;
        if (!wasOpen) undo.push(() => (more.open = false));
        await wait(450, signal);
        const facts = [...more.querySelectorAll<HTMLElement>(".lg-agents-fact")].filter(visible);
        const guard = facts.find((f) => /guardrails/i.test(text(f.querySelector("h3")))) ?? facts.at(-1);
        const codeMode = facts.find((f) => /code mode/i.test(text(f.querySelector("h3"))));
        if (codeMode) await show(codeMode.querySelector<HTMLElement>("h3") ?? codeMode, "Two tools instead of 54", 1800);
        if (guard) await show(guard.querySelector<HTMLElement>("h3") ?? guard, "It can do what you can, nothing more", 2200);
      }
    } else if (demo === "facts") {
      const row = firstVisible([".lg-facts-list > li"]);
      if (row) await rest(row, "Verified: drafts may use it", 1800);
      hand.say(null);
      await rest(spot, caption, 2000);
    } else if (demo === "draft") {
      const button = spot.matches("button") ? spot : (spot.querySelector<HTMLElement>('button[type="submit"]') ?? spot);
      if (!live || (button as HTMLButtonElement).disabled) {
        await rest(button, caption);
      } else {
        const letters = await draftNow(button);
        if (letters[0]) {
          await show(letters[0].querySelector<HTMLElement>(".lg-letter-head") ?? letters[0], "Draft 1, from your verified facts", 1700);
          if (letters[1]) await show(letters[1].querySelector<HTMLElement>(".lg-letter-head") ?? letters[1], "Draft 2 takes another angle", 1700);
          const check = letters[0].querySelector<HTMLElement>(".lg-cc-head");
          if (check) await show(check, "Each one is fact checked", 1800);
          // Side by side on a wide screen, draft 2 runs longer (its read-through). End with draft
          // 1's foot high enough that the card fits in the space under it, so neither draft nor
          // draft 2's flagged line sits under the card.
          if (!phone && card && letters[1]) {
            const one = letters[0].getBoundingClientRect();
            const two = letters[1].getBoundingClientRect();
            // The card grows by its "Your turn" line once the demo ends: room for that size.
            const room = Math.max(card.offsetHeight, 360) + 32;
            const by = Math.round(one.bottom - (window.innerHeight - room));
            if (two.left >= one.right - 1 && two.bottom - one.bottom >= room && by > 0 && (!check || check.getBoundingClientRect().top - by >= bandTop())) {
              window.scrollBy({ top: by, behavior: smooth() });
              await wait(480, signal);
              replace();
            }
          }
        }
      }
    } else if (demo === "check") {
      // A draft's own check when there is one (live, drafted first if there is none yet);
      // otherwise the card's drawing of a flagged line.
      const pickCheck = () =>
        document.querySelector<HTMLElement>(".lg-claimcheck:has(.lg-flag)") ??
        document.querySelector<HTMLElement>(".lg-claimcheck:has(.lg-cc-actions button[type='submit']:not(:disabled))") ??
        document.querySelector<HTMLElement>(".lg-claimcheck");
      let checkBox = anchor.matches(".lg-claimcheck:has(.lg-flag)") ? anchor : pickCheck();
      if (!checkBox && live) {
        const button = document.querySelector<HTMLButtonElement>('#draft-email button[type="submit"]');
        if (button && !button.disabled) {
          await draftNow(button);
          checkBox = await until(pickCheck, 3000, signal);
        }
      }
      if (checkBox && live) {
        // The AI part of the check, when it hasn't run on this draft yet.
        const run = checkBox.querySelector<HTMLButtonElement>(".lg-cc-actions button[type='submit']:not(:disabled)");
        if (run) {
          await point(run, true);
          run.click();
          hand.say("Reads it against your verified facts");
          await until(() => !checkBox!.querySelector(".lg-cc-actions button[type='submit']") || checkBox!.querySelector(".lg-preview .lg-flag"), 20000, signal);
          hand.say(null);
        }
      }
      const art = card?.querySelector<HTMLElement>('.lg-tour-art[data-art="check"]') ?? null;
      const flag = (checkBox && (checkBox.querySelector<HTMLElement>(".lg-preview .lg-flag") ?? firstVisible(["mark", "li"], checkBox))) ?? art?.querySelector<HTMLElement>(".lg-tour-art-flag") ?? null;
      if (flag && checkBox) {
        const finding = checkBox.querySelector<HTMLElement>(".lg-cc-part li");
        if (finding) await show(finding, "What it found, and why", 2000);
        await show(flag, "Not on your fact sheet: fix it or cut it", 2600);
      } else if (flag) {
        await point(flag, false);
        if (art) {
          art.removeAttribute("data-live");
          void art.offsetWidth;
          art.setAttribute("data-live", "");
          undo.push(() => art.removeAttribute("data-live"));
        }
        await wait(2600, signal);
      } else {
        await rest(spot, caption, 2000);
      }
    } else if (demo === "invite" || demo === "ask") {
      const field = spot.matches("input, textarea")
        ? (spot as HTMLInputElement)
        : (anchor.querySelector<HTMLInputElement>('input[type="email"], input[type="text"], textarea') ?? null);
      if (field && !field.value && !field.readOnly) {
        await point(field, false, true);
        const question = "Which fresh leads are free to claim?";
        const typed = demo === "invite" ? "alex.rivera@gmail.com" : question;
        await type(field, typed, signal);
        const go = demo === "ask" && live ? field.form?.querySelector<HTMLButtonElement>('button[type="submit"]') : null;
        if (go) {
          const before = document.querySelectorAll(".lg-askturn").length;
          await point(go, true);
          go.click();
          hand.say("Asking");
          const turn = await until(() => {
            const turns = document.querySelectorAll<HTMLElement>(".lg-askturn");
            const last = turns[turns.length - 1];
            return turns.length > before && last && !last.querySelector(".lg-askwait") ? last : null;
          }, 20000, signal);
          hand.say(null);
          if (turn) {
            const answer = turn.querySelector<HTMLElement>(".lg-askans") ?? turn;
            const chips = turn.querySelector<HTMLElement>("[data-ask-chips]");
            if (chips) await show(chips, "It read your question as filters", 1900);
            const claim = turn.querySelector<HTMLElement>(".lg-askrow button, .lg-askrow .lg-btn");
            if (claim) await show(claim, "Act on a row right here", 2000);
            else await show(answer, "Your own data, nothing invented", 2000);
          }
        } else {
          undo.push(() => setValue(field, ""));
          await wait(1500, signal);
        }
      } else {
        await rest(spot, caption, 2000);
      }
    } else if (demo === "explain") {
      const button = spot.matches("button") ? spot : (anchor.querySelector<HTMLElement>("button") ?? spot);
      if (!live || (button as HTMLButtonElement).disabled) {
        await rest(button, caption);
      } else {
        const had = text(document.querySelector(".lg-explain-text"));
        await point(button, true);
        button.click();
        hand.say("Reading your numbers");
        const out = await until(() => {
          const el = document.querySelector<HTMLElement>(".lg-explain-text");
          return el && text(el) && text(el) !== had ? el : null;
        }, 20000, signal);
        hand.say(null);
        if (out) {
          await wait(400, signal);
          const first = out.querySelector<HTMLElement>("p") ?? out;
          await show(first, "Counted by Coppice, worded by AI", 2200);
          const fact = out.querySelector<HTMLElement>(".lg-fact");
          if (fact) await show(fact, "Every number links back to the table", 2000);
        }
      }
    } else if (demo === "recap") {
      const open = firstVisible(["capsule-recap"]);
      if (!open) {
        await rest(spot, caption);
      } else {
        await point(open, true);
        open.click();
        const dialog = await until(() => document.querySelector<HTMLDialogElement>("dialog.lg-cap-recap[open]"), 2000, signal);
        if (dialog) {
          undo.push(() => {
            if (dialog.open) dialog.close();
          });
          hand.raise();
          await wait(1600, signal);
          for (let page = 0; page < 3; page++) {
            const next = [...dialog.querySelectorAll<HTMLButtonElement>(".lg-btn-primary")].find((b) => visible(b) && /next/i.test(text(b)));
            if (!next) break;
            await hand.glide(next, signal);
            await hand.tap(signal);
            next.click();
            await wait(2000, signal);
          }
          const close = dialog.querySelector<HTMLElement>(".lg-cap-close");
          if (close) {
            await hand.glide(close, signal);
            hand.say("A dozen cards. Open it any time");
            await wait(1500, signal);
            hand.say(null);
          }
        }
      }
    } else if (demo === "mcp") {
      const lines = [...document.querySelectorAll<HTMLElement>(".lg-agents-access .lg-act-line")].filter(visible).slice(0, 2);
      for (const [i, line] of lines.entries()) await rest(line, i === 0 ? "Each change shows who and which agent" : null, 1500);
      hand.say(null);
      if (spot !== anchor || !lines.length) await rest(spot, caption, 2000);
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

  // Presses Draft two emails and waits for the letters (scripted in a demo copy: about 2 seconds).
  async function draftNow(button: HTMLElement): Promise<HTMLElement[]> {
    const before = new Set(document.querySelectorAll(".lg-letters .lg-letter"));
    await point(button, true);
    button.click();
    hand.say("Writing from your verified facts");
    const letters = await until(() => {
      const all = [...document.querySelectorAll<HTMLElement>(".lg-letters .lg-letter:not(.lg-letter-wait)")];
      return all.length > 0 && all.some((l) => !before.has(l)) ? all : null;
    }, 25000, signal);
    hand.say(null);
    await wait(300, signal);
    return letters ?? [];
  }

  // The board: the stage menu opens, the pointer rests on the next stage, and a copy of the card
  // moves into that column (nothing is saved). Then the menu closes.
  async function boardDemo() {
    let target = spot;
    // On a phone the stage menu must not cover the tour's sheet: a card just above the sheet,
    // whose menu opens upward for lack of room below; failing that, the sheet steps aside while
    // the menu is open.
    const phoneSheet = card && phone ? card : null;
    if (phoneSheet) {
      const sheetTop = phoneSheet.getBoundingClientRect().top;
      const low = [...document.querySelectorAll<HTMLElement>(anchorSelector("slip-move"))].filter((b) => {
        const r = b.getBoundingClientRect();
        return visible(b) && r.top > 300 && r.bottom < sheetTop - 8;
      });
      if (low[0]) target = low[0];
    }
    const button = target.matches("button") ? target : (target.querySelector<HTMLElement>("button[aria-haspopup], button") ?? target);
    await point(button, true);
    if (button.getAttribute("aria-expanded") === "true") return;
    button.click();
    const closeMenu = () => {
      if (button.getAttribute("aria-expanded") !== "true") return;
      escapeKey(document.activeElement);
      window.setTimeout(() => {
        if (button.getAttribute("aria-expanded") === "true") button.click();
      }, 120);
    };
    undo.push(closeMenu);
    const menu = await until(() => [...document.querySelectorAll<HTMLElement>('[role="menu"]')].find((m) => visible(m)), 1200, signal);
    if (!menu) return;
    if (phoneSheet && menu.getBoundingClientRect().bottom > phoneSheet.getBoundingClientRect().top) {
      phoneSheet.setAttribute("data-away", "");
      undo.push(() => phoneSheet.removeAttribute("data-away"));
    }
    const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(visible);
    const here = items.findIndex((i) => i.getAttribute("aria-current") === "true");
    const pick = items.slice(here + 1).find((i) => i.getAttribute("aria-disabled") !== "true" && !/declin|claim|release/i.test(text(i))) ?? null;
    if (!pick) {
      await wait(1500, signal);
      return;
    }
    const stage = text(pick);
    await hand.glide(pick, signal);
    hot(pick, true);
    undo.push(() => hot(pick, false));
    hand.say(`Pick ${stage}`);
    await wait(1300, signal);
    hand.say(null);
    hot(pick, false);
    closeMenu();
    phoneSheet?.removeAttribute("data-away");
    await wait(250, signal);
    // The card moving there: a copy glides from the card to the top of that column.
    const slip = button.closest<HTMLElement>("[data-slip]");
    const column = [...document.querySelectorAll<HTMLElement>(".lg-bcol")].find((c) => {
      const head = c.querySelector("[data-stage-head], header, h2, h3, p");
      return head && text(head).toLowerCase().startsWith(stage.toLowerCase());
    });
    const dest = column?.querySelector<HTMLElement>("[data-slip]") ?? column ?? null;
    const destBox = dest?.getBoundingClientRect();
    if (!slip || !destBox || destBox.left < 0 || destBox.right > window.innerWidth) {
      // The column is off screen (a phone shows one column at a time): the caption says it instead.
      hand.say(`It moves to ${stage}`);
      await wait(1800, signal);
      return;
    }
    const from = slip.getBoundingClientRect();
    const ghost = slip.cloneNode(true) as HTMLElement;
    for (const el of [ghost, ...ghost.querySelectorAll<HTMLElement>("[id], [data-tour], [data-slip]")]) {
      el.removeAttribute("id");
      el.removeAttribute("data-tour");
      el.removeAttribute("data-slip");
    }
    ghost.classList.add("lg-tour-ghost");
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.style.setProperty("left", `${Math.round(from.left)}px`);
    ghost.style.setProperty("top", `${Math.round(from.top)}px`);
    ghost.style.setProperty("width", `${Math.round(from.width)}px`);
    document.body.appendChild(ghost);
    slip.setAttribute("data-tour-moving", "");
    undo.push(() => {
      slip.removeAttribute("data-tour-moving");
      ghost.remove();
    });
    const dx = destBox.left - from.left;
    const dy = (column === dest ? destBox.top + 48 : destBox.top) - from.top;
    hand.say(null);
    const move = ghost.animate(
      calm ? [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx}px, ${dy}px)` }] :
      [
        { transform: "translate(0, 0) rotate(0deg)" },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 24}px) rotate(-1.5deg)`, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) rotate(0deg)` },
      ],
      { duration: calm ? 1 : 900, easing: "cubic-bezier(.45,.05,.2,1)", fill: "forwards" },
    );
    const handMove = hand.el.animate([{ transform: "translate(0, 0)" }, { transform: `translate(${dx}px, ${dy}px)` }], {
      duration: calm ? 1 : 900,
      easing: "cubic-bezier(.45,.05,.2,1)",
      fill: "forwards",
    });
    await wait(calm ? 60 : 950, signal);
    handMove.cancel();
    hand.at({ x: hand.x + dx, y: hand.y + dy });
    void move;
    hand.say(`Now it's in ${stage}`);
    await wait(1800, signal);
  }

  // Add a company: the Add menu (the phone's Add sheet), then the real form with the name of a
  // company that is already here. Live, Save is pressed: the duplicate check stops it before
  // anything is saved. Then back to the queue.
  async function addDemo() {
    // A company that is already here, by its exact name (the row link's title holds it alone; its
    // text also holds the last note).
    const existing = [...document.querySelectorAll<HTMLElement>("a.lg-qopen[title], a.lg-slip-link[title]")].map((el) => (el.getAttribute("title") ?? "").trim()).find((n) => n.length >= 3) ?? "";
    const button = spot.matches("button, a[href]") ? spot : (spot.querySelector<HTMLElement>("button, a[href]") ?? spot);
    await point(button, true);
    if (button.getAttribute("aria-expanded") !== "true") button.click();
    const link = await until(
      () => [...document.querySelectorAll<HTMLAnchorElement>('[role="menu"] a[href$="/companies/new"], dialog[open] a[href$="/companies/new"]')].find(visible),
      1500,
      signal,
    );
    const importLink = [...document.querySelectorAll<HTMLAnchorElement>('[role="menu"] a[href$="/import"], dialog[open] a[href$="/import"]')].find(visible);
    if (!link) {
      await wait(1500, signal);
      return;
    }
    // A sheet or menu it opened is closed again if it stops here.
    undo.push(() => {
      if (button.getAttribute("aria-expanded") === "true") escapeKey(document.activeElement);
      for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) if (!dialog.closest("[data-tour-card]") && dialog.querySelector('a[href$="/companies/new"]')) dialog.close();
    });
    hand.raise();
    if (importLink) {
      await hand.glide(importLink, signal);
      hand.say("Your whole spreadsheet, as it is");
      await wait(1400, signal);
    }
    await hand.glide(link, signal);
    hand.say("Or one company by hand");
    await wait(1100, signal);
    hand.say(null);
    await hand.tap(signal);
    // On the form's page the card folds to its Stop button, out of the form's way.
    card?.setAttribute("data-stoponly", "");
    undo.push(() => card?.removeAttribute("data-stoponly"));
    undo.push(() => {
      if (/\/companies\/new$/.test(window.location.pathname)) window.history.back();
    });
    link.click();
    const name = await until(() => document.querySelector<HTMLInputElement>('form.lg-newform input[name="name"]'), 8000, signal);
    if (!name) return;
    await wait(350, signal);
    await point(name);
    const typed = existing || "Northfield Bike Co";
    undo.push(() => setValue(name, ""));
    await type(name, typed, signal);
    await wait(400, signal);
    const save = name.form?.querySelector<HTMLButtonElement>('button.lg-btn-primary[type="submit"]:not([name])');
    // Live, and only with the name of a company already here, so the check stops the save.
    if (live && existing && name.value === existing && save && !save.disabled) {
      await point(save, true);
      save.click();
      const warn = await until(() => document.querySelector<HTMLElement>("form.lg-newform .lg-warn-box"), 8000, signal);
      if (warn) await show(warn, "Caught before anything is saved", 2800);
    } else if (save) {
      await rest(save, "Save checks for duplicates first", 2000);
    }
  }
}
