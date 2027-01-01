// Draws the red outlines and numbered tags. Everything sits in one fixed layer that takes no clicks, so
// the page under it keeps its layout and behaves as it always does. Positions are set from script
// (element.style.setProperty), which the strict Content-Security-Policy allows; no style attributes are
// written into the HTML.

export type Item = { id: string; selector: string; number: number; title: string; detail: string };
export type Marks = { goTo: (id: string) => Promise<boolean> | false; redraw: () => void; stop: () => void };

type Mark = { item: Item; el: HTMLElement; box: HTMLElement; tag: HTMLElement | null; clips: HTMLElement[] };

// A selector can match a whole column of rows; outlining the first few says it just as well.
const MAX_PER_ITEM = 3;
const GAP = 3;
// The bars that stay put while the page scrolls under them: no red is drawn over them for what is beneath.
const BARS = ".lg-tabbar, .lg-head, .ld-nav";

const make = (className: string, text = "") => {
  const el = document.createElement("div");
  el.className = className;
  el.textContent = text;
  return el;
};
const px = (n: number) => `${Math.round(n)}px`;
const place = (el: HTMLElement, x: number, y: number) => {
  el.style.setProperty("left", px(x));
  el.style.setProperty("top", px(y));
};

const visible = (el: HTMLElement) => {
  if (!el.checkVisibility({ visibilityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2;
};

// The ancestors that can cut an element off: scrolling panels and anything that hides its overflow.
function clipsOf(el: HTMLElement): HTMLElement[] {
  const clips: HTMLElement[] = [];
  for (let at: HTMLElement | null = el; at && at !== document.body; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (at !== el && (style.overflowX !== "visible" || style.overflowY !== "visible")) clips.push(at);
    if (style.position === "fixed" || at.matches(":modal, :popover-open")) break;
  }
  return clips;
}

export function createMarks(layer: HTMLElement, items: Item[], onFound: (ids: ReadonlySet<string>) => void): Marks {
  let marks: Mark[] = [];
  let found = "";
  let onTop = "";
  let dialogOpen = false;
  let shown: Mark | null = null;
  const tip = make("rv-tip");
  tip.append(make("rv-tip-title"), make("rv-tip-detail"));
  tip.hidden = true;
  const canvas = make("rv-canvas");
  layer.append(canvas, tip);

  // An open dialog is drawn above everything else on the page, so the layer is opened again after it.
  const raise = () => {
    if (layer.matches(":popover-open")) layer.hidePopover();
    layer.showPopover();
  };

  function scan() {
    const open = [...document.querySelectorAll<HTMLElement>("dialog:modal, [popover]:popover-open")].filter((el) => el !== layer && !el.matches("[data-rv-own]"));
    const signature = open.map((el) => `${el.tagName}${el.className}${el.id}`).join("|");
    if (signature !== onTop || !layer.matches(":popover-open")) {
      onTop = signature;
      raise();
    }
    // With a dialog open, only what is in it can be used or seen.
    const dialog = open.filter((el) => el.matches(":modal")).at(-1);
    const next: Mark[] = [];
    for (const item of items) {
      const els = [...(dialog ?? document).querySelectorAll<HTMLElement>(item.selector)];
      if (dialog?.matches(item.selector)) els.unshift(dialog);
      for (const el of els.filter(visible).slice(0, MAX_PER_ITEM)) {
        const old = marks.find((m) => m.el === el && m.item === item);
        next.push(old ? { ...old, clips: clipsOf(el) } : { item, el, box: make("rv-box"), tag: null, clips: clipsOf(el) });
      }
    }
    for (const m of marks) {
      if (next.some((n) => n.box === m.box)) continue;
      m.box.remove();
      m.tag?.remove();
      if (shown?.box === m.box) hideTip();
    }
    for (const m of next) {
      if (m.tag) continue;
      m.tag = make("rv-tag", String(m.item.number));
      canvas.append(m.box, m.tag);
    }
    marks = next;
    dialogOpen = dialog !== undefined;
    const ids = [...new Set(marks.map((m) => m.item.id))];
    if (ids.join() !== found) {
      found = ids.join();
      onFound(new Set(ids));
    }
    draw();
  }

  function draw() {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    // Read every position before writing any, so the browser lays the page out once.
    const bars = [...document.querySelectorAll<HTMLElement>(BARS)].filter((bar) => visible(bar) && /fixed|sticky/.test(getComputedStyle(bar).position)).map((el) => ({ el, rect: el.getBoundingClientRect() }));
    const rects = marks.map((m) => {
      const r = m.el.getBoundingClientRect();
      let [left, top, right, bottom] = [r.left - GAP, r.top - GAP, r.right + GAP, r.bottom + GAP];
      for (const clip of m.clips) {
        const c = clip.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, c.left), Math.max(top, c.top), Math.min(right, c.right), Math.min(bottom, c.bottom)];
      }
      for (const bar of bars) {
        if (dialogOpen || bar.el.contains(m.el)) continue;
        if (bar.rect.top > height / 2) bottom = Math.min(bottom, bar.rect.top);
        else top = Math.max(top, bar.rect.bottom);
      }
      return { left: Math.max(left, 1), top, right: Math.min(right, width - 1), bottom };
    });
    const tags: { x: number; y: number; w: number }[] = [];
    marks.forEach((m, i) => {
      const r = rects[i];
      const hidden = r.right - r.left < 4 || r.bottom - r.top < 4 || r.bottom < 0 || r.top > height;
      m.box.hidden = hidden;
      const tag = m.tag as HTMLElement;
      tag.hidden = hidden;
      if (hidden) return;
      place(m.box, r.left, r.top);
      m.box.style.setProperty("width", px(r.right - r.left));
      m.box.style.setProperty("height", px(r.bottom - r.top));
      // The tag sits on the box's top right corner, clear of the words, which start on the left. Where
      // two would land on each other, the later one moves along.
      const w = 12 + String(m.item.number).length * 8;
      const y = Math.max(r.top - 14, 0);
      let x = Math.min(Math.max(r.right - w + 6, 0), width - w);
      for (const t of tags) if (Math.abs(t.y - y) < 18 && x < t.x + t.w && x + w > t.x) x = t.x - w - 2;
      if (x < 0) x = 0;
      tags.push({ x, y, w });
      place(tag, x, y);
    });
    // The red stops at the panel in the corner.
    const p = document.querySelector(".rv-panel")?.getBoundingClientRect();
    const hole = p ? `, ${px(p.left)} ${px(p.top)}, ${px(p.left)} ${px(p.bottom)}, ${px(p.right)} ${px(p.bottom)}, ${px(p.right)} ${px(p.top)}, ${px(p.left)} ${px(p.top)}, 0 0` : "";
    canvas.style.setProperty("clip-path", hole ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0${hole})` : "none");
    if (shown) placeTip(shown);
  }

  function placeTip(m: Mark) {
    const t = (m.tag as HTMLElement).getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const on = m.box.getBoundingClientRect();
    // Beside what it is about, never over it if there is room: above, or else below.
    const above = Math.min(t.top, on.top) - box.height - 6;
    const below = on.bottom + 6;
    const y = above >= 8 ? above : below + box.height < window.innerHeight ? below : t.bottom + 6;
    place(tip, Math.max(8, Math.min(t.right - box.width, document.documentElement.clientWidth - box.width - 8)), y);
  }
  function showTip(m: Mark) {
    if (shown?.box === m.box) return;
    shown = m;
    tip.children[0].textContent = `${m.item.number}. ${m.item.title}`;
    tip.children[1].textContent = m.item.detail;
    tip.hidden = false;
    placeTip(m);
  }
  function hideTip() {
    shown = null;
    tip.hidden = true;
  }

  // The layer takes no clicks, and a dialog makes everything outside it unclickable, so the tag under
  // the pointer is worked out from where the pointer is.
  // A tag behind the panel can't be seen, so a press there is for the panel.
  const onPanel = (e: Event) => (e.target as Element).closest?.("[data-rv-own]") !== null;
  const tagAt = (x: number, y: number, pad: number) =>
    marks.find((m) => {
      if (!m.tag || m.tag.hidden) return false;
      const r = m.tag.getBoundingClientRect();
      return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
    });
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const m = onPanel(e) ? undefined : tagAt(e.clientX, e.clientY, 0);
    if (m) showTip(m);
    else if (shown) hideTip();
  };
  // A press on a tag is for the tag alone, never for what is under it.
  const onPress = (e: MouseEvent) => {
    if (e.type === "click" && e.detail === 0) return; // pressed from the keyboard or a script
    if (onPanel(e)) return;
    const m = tagAt(e.clientX, e.clientY, (e as PointerEvent).pointerType === "touch" ? 6 : 2);
    if (!m) {
      if (e.type === "click") hideTip();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== "click") return;
    hideTip();
    showTip(m);
  };

  let timer = 0;
  let frame = 0;
  const later = () => {
    if (!timer) timer = window.setTimeout(() => ((timer = 0), scan()), 150);
  };
  const soon = () => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), draw()));
  };
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !layer.contains(r.target) && !(r.target as Element).closest?.("[data-rv-own]"))) later();
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "open", "hidden", "data-open", "data-view", "aria-expanded", "aria-selected"] });
  const stopped = new AbortController();
  const { signal } = stopped;
  window.addEventListener("scroll", soon, { capture: true, passive: true, signal });
  window.addEventListener("resize", later, { signal });
  document.addEventListener("transitionend", soon, { signal });
  document.addEventListener("animationend", later, { signal });
  document.addEventListener("toggle", later, { capture: true, signal });
  document.addEventListener("pointermove", onMove, { passive: true, signal });
  for (const type of ["pointerdown", "mousedown", "click"] as const) document.addEventListener(type, onPress as EventListener, { capture: true, signal });
  // Things that move without telling anyone (a picture loading, a script moving a card).
  const tick = window.setInterval(() => !document.hidden && scan(), 1000);
  scan();

  return {
    redraw: draw,
    goTo(id) {
      scan();
      const item = items.find((i) => i.id === id);
      if (!item) return false;
      let mark = marks.find((m) => m.item.id === id);
      if (!mark) {
        // Folded away: open the sections around it.
        const el = document.querySelector<HTMLElement>(item.selector);
        for (let d = el?.closest<HTMLDetailsElement>("details:not([open])"); d; d = d.parentElement?.closest<HTMLDetailsElement>("details:not([open])")) d.open = true;
        scan();
        mark = marks.find((m) => m.item.id === id);
      }
      if (!mark) return false;
      const tall = mark.el.getBoundingClientRect().height > window.innerHeight * 0.7;
      mark.el.scrollIntoView({ block: tall ? "start" : "center", behavior: "instant" });
      if (tall) window.scrollBy({ top: -90, behavior: "instant" });
      draw();
      const at = mark;
      for (const m of marks) if (m.item.id === id) m.box.dataset.flash = "";
      showTip(at);
      return new Promise((done) =>
        window.setTimeout(() => {
          for (const m of marks) delete m.box.dataset.flash;
          done(true);
        }, 1200),
      );
    },
    stop() {
      stopped.abort();
      observer.disconnect();
      clearInterval(tick);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      layer.replaceChildren();
      onFound(new Set());
    },
  };
}
