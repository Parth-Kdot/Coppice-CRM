"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { searchCompanies } from "@/app/(app)/[workspaceId]/search-actions";
import type { FoundCompany } from "@/lib/search";
import { STAGE_LABELS, TERMINAL_STAGES } from "@/lib/stages";
import { AiDraftIcon, BoardIcon, CapsuleIcon, FactsIcon, ImportIcon, PlusIcon, QueueIcon, SearchIcon, SettingsIcon, SproutIcon, StageGlyph, StatsIcon, UserIcon } from "./icons";
import { asksQuestion } from "./ask/question";
import { SampleTag } from "./sample-tag";
import { OverdueMark } from "./overdue";

// The command palette: an index card on paper with ruled lines. Results are grouped under two
// headers, Companies (found on the server, in this workspace) and Go to (the pages of the app).
// Arrow keys move, Enter runs, Escape closes. It is a modal dialog, so focus stays inside it, and
// focus goes back to where it was when it closes. `/` and Cmd K (Ctrl K elsewhere) open it from any
// workspace screen unless the person is typing in a field. On a phone it fills the screen, the
// placeholder is just "Search" and the close button reads "Cancel". With nothing typed it offers
// three things (My follow-ups, Board, Add a company); every other page is found by typing. The key
// legend shows only with a mouse or trackpad, and only for the first three opens.

type PaletteApi = { open: () => void };
const PaletteContext = createContext<PaletteApi>({ open: () => undefined });
export const usePalette = (): PaletteApi => useContext(PaletteContext);

const subscribeNothing = () => () => undefined;

// Whether to print the Command key or Ctrl in the keycaps. Server and first paint say Ctrl.
function useShortcutLabel(): string {
  const apple = useSyncExternalStore(
    subscribeNothing,
    () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent),
    () => false,
  );
  return apple ? "⌘K" : "Ctrl K";
}

const isTyping = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return Boolean(el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable));
};

// When the palette sends you somewhere on the page you are already on, focus goes to that page's
// heading, or to the part a hash names ("#yours", "#fresh"), so keyboard and screen reader users
// start at what they asked for. The page is told about the hash with an "lg-hash" event (a
// same-page push fires no hashchange), so Fresh leads can open. A move to another page is the
// shell's job (WorkspaceShell focuses the new page's h1 or hash target once it has loaded).
function focusPageStart(hash = "") {
  const main = document.getElementById("main");
  if (hash) window.dispatchEvent(new CustomEvent("lg-hash", { detail: hash }));
  const anchor = hash ? document.getElementById(hash) : null;
  const heading = main?.querySelector<HTMLElement>("h1");
  const target = anchor ?? heading ?? main;
  if (!target) return;
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

export function PaletteProvider({ workspaceId, askOn = false, scoutOn = false, demo = false, children }: { workspaceId: string; askOn?: boolean; scoutOn?: boolean; demo?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const router = useRouter();

  const navigate = useCallback(
    (href: string) => {
      const path = href.split(/[?#]/)[0];
      const hash = href.includes("#") ? href.slice(href.indexOf("#") + 1) : "";
      opener.current = null;
      router.push(href);
      // Same page: nothing loads, so focus moves here. Another page: the shell moves it once loaded.
      if (path === window.location.pathname) requestAnimationFrame(() => focusPageStart(hash));
    },
    [router],
  );

  const show = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    const back = opener.current;
    opener.current = null;
    // Give focus back after the dialog has left, unless the page moved on and the element is gone.
    requestAnimationFrame(() => {
      if (back && back.isConnected && document.activeElement === document.body) back.focus();
    });
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.isComposing) return;
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey;
      const chord = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      if (!slash && !chord) return;
      if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      show();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show]);

  const api = useMemo(() => ({ open: show }), [show]);
  return (
    <PaletteContext.Provider value={api}>
      {children}
      {open && <CommandPalette workspaceId={workspaceId} askOn={askOn} scoutOn={scoutOn} demo={demo} onClose={close} onNavigate={navigate} />}
    </PaletteContext.Provider>
  );
}

// The always-visible search bar in the page header. A button that opens the palette.
export function SearchBar({ className = "" }: { className?: string }) {
  const { open } = usePalette();
  const shortcut = useShortcutLabel();
  return (
    <button type="button" className={`lg-searchbar ${className}`} onClick={open} aria-haspopup="dialog" aria-keyshortcuts="/ Meta+K Control+K" data-tour="search">
      <SearchIcon size={18} />
      <span className="lg-searchbar-text">Search companies or pages</span>
      <span className="lg-keycaps" aria-hidden="true">
        <kbd>/</kbd>
        <kbd>{shortcut}</kbd>
      </span>
    </button>
  );
}

// ----- What the palette lists -----

type PageItem = { kind: "page"; key: string; label: string; hint: string; href: string; words: string; icon: ReactNode };
type CompanyItem = { kind: "company"; key: string; company: FoundCompany; href: string };
type Item = PageItem | CompanyItem;
type Group = { id: "ask" | "companies" | "pages" | "filter"; title: string; items: Item[] };

// With nothing typed, only these three; the rest are found by typing.
const SUGGESTED = ["yours", "board", "new"];

function pageItems(workspaceId: string, query: string, askOn: boolean, scoutOn: boolean, demo: boolean): PageItem[] {
  const base = `/${workspaceId}`;
  const pages: PageItem[] = [
    { kind: "page", key: "yours", label: "My follow-ups", hint: "Due companies you claimed", href: `${base}#yours`, words: "my mine yours follow-ups due claimed queue", icon: <QueueIcon size={18} /> },
    { kind: "page", key: "board", label: "Board", hint: "Companies by stage", href: `${base}/board`, words: "board stages companies pipeline", icon: <BoardIcon size={18} /> },
    { kind: "page", key: "new", label: "Add a company", hint: "New company", href: `${base}/companies/new`, words: "add new create company", icon: <PlusIcon size={18} /> },
    { kind: "page", key: "queue", label: "Queue", hint: "Follow-ups that are due", href: base, words: "queue home due follow-ups today", icon: <QueueIcon size={18} /> },
    { kind: "page", key: "fresh", label: "Fresh leads", hint: "Never contacted", href: `${base}#fresh`, words: "fresh leads never contacted new uncontacted", icon: <SproutIcon size={18} /> },
    ...(askOn && scoutOn
      ? [{ kind: "page" as const, key: "prospects", label: "Find prospects", hint: "Companies named on Scout pages", href: `${base}/prospects`, words: "find prospects scout new companies sponsors leads suggestions", icon: <SproutIcon size={18} /> }]
      : []),
    { kind: "page", key: "import", label: "Import", hint: "Bring in a spreadsheet", href: `${base}/import`, words: "import csv spreadsheet upload sheet", icon: <ImportIcon size={18} /> },
    { kind: "page", key: "facts", label: "Fact sheet", hint: "What drafts may say", href: `${base}/facts`, words: "facts fact sheet packet pdf ai verify", icon: <FactsIcon size={18} /> },
    { kind: "page", key: "stats", label: "Stats", hint: "Which templates get replies", href: `${base}/stats`, words: "stats templates reply rate", icon: <StatsIcon size={18} /> },
    ...(askOn
      ? [{ kind: "page" as const, key: "ask", label: "Ask Coppice", hint: "Ask about your pipeline", href: `${base}/ask`, words: "ask coppice question copilot assistant ai help how", icon: <AiDraftIcon size={18} /> }]
      : []),
    { kind: "page", key: "capsule", label: "Time Capsule", hint: "Your year, and the handoff", href: `${base}/capsule`, words: "time capsule year recap wrapped handoff turnover archive playbook", icon: <CapsuleIcon size={18} /> },
    { kind: "page", key: "settings", label: "Settings", hint: "Members and claim window", href: `${base}/settings`, words: "settings members invite claim window ai owner", icon: <SettingsIcon size={18} /> },
    // A demo visitor has the one workspace.
    ...(demo ? [] : [{ kind: "page" as const, key: "workspaces", label: "Switch workspace", hint: "Your workspaces", href: "/workspaces?list=1", words: "switch workspace workspaces club team", icon: <UserIcon size={18} /> }]),
  ];
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found =
    tokens.length === 0
      ? SUGGESTED.map((key) => pages.find((p) => p.key === key) as PageItem)
      : pages.filter((p) => tokens.every((t) => `${p.label} ${p.words}`.toLowerCase().includes(t)));
  const text = query.trim().slice(0, 100);
  // Filtering the board is a real thing the board does with ?q=.
  if (text) {
    found.push({
      kind: "page",
      key: "board-filter",
      label: `Filter the board for \u201c${text}\u201d`,
      hint: "Board search",
      href: `${base}/board?q=${encodeURIComponent(text)}`,
      words: "",
      icon: <BoardIcon size={18} />,
    });
  }
  return found;
}

// The first row for a question: Enter opens Ask Coppice with it in the question box, ready to ask.
function askItem(workspaceId: string, query: string): PageItem {
  const text = query.trim();
  return {
    kind: "page",
    key: "ask-question",
    label: `Ask Coppice: ${text.slice(0, 100)}`,
    hint: "Ask a question",
    href: `/${workspaceId}/ask?q=${encodeURIComponent(text.slice(0, 500))}`,
    words: "",
    icon: <AiDraftIcon size={18} />,
  };
}

// A phone or tablet: no keyboard legend, a short placeholder and a "Cancel" button.
const COARSE = "(pointer: coarse)";
export function useCoarsePointer(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(COARSE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(COARSE).matches,
    () => false,
  );
}

// How many times this browser has opened the palette, so the key legend can stop after three.
const OPENS_KEY = "lg-palette-opens";
function countOpen(): number {
  try {
    const seen = Number(window.localStorage.getItem(OPENS_KEY)) || 0;
    window.localStorage.setItem(OPENS_KEY, String(seen + 1));
    return seen;
  } catch {
    return 0;
  }
}

function CommandPalette({ workspaceId, askOn, scoutOn, demo, onClose, onNavigate }: { workspaceId: string; askOn: boolean; scoutOn: boolean; demo: boolean; onClose: () => void; onNavigate: (href: string) => void }) {
  const shortcut = useShortcutLabel();
  const coarse = useCoarsePointer();
  // Read once when the palette opens (it only ever renders in the browser).
  const [opensBefore] = useState(countOpen);
  const showLegend = !coarse && opensBefore < 3;
  const onBoard = usePathname() === `/${workspaceId}/board`;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ query: string; companies: FoundCompany[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const requests = useRef(0);

  const text = query.trim();

  // Company search: a short pause after typing, then one read on the server. A slow answer to an
  // earlier text never replaces the answer to the current one.
  useEffect(() => {
    if (!text) return;
    const mine = ++requests.current;
    const timer = window.setTimeout(() => {
      searchCompanies(workspaceId, text)
        .then((result) => {
          if (mine !== requests.current) return;
          if (result.ok) {
            setFailed(false);
            setFound({ query: text, companies: result.data });
          } else {
            setFailed(true);
          }
        })
        .catch(() => {
          if (mine === requests.current) setFailed(true);
        });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [text, workspaceId]);

  const groups = useMemo<Group[]>(() => {
    const companies: CompanyItem[] =
      text && found?.query === text
        ? found.companies.map((company) => ({ kind: "company", key: `c-${company.id}`, company, href: `/${workspaceId}/companies/${company.id}` }))
        : [];
    const pages = pageItems(workspaceId, query, askOn, scoutOn, demo);
    // "Filter the board for ..." is its own group. On the board it is the first thing offered for
    // typed text, except when no company matches and a page does ("sett" means Settings, not an
    // empty board); elsewhere it comes after the pages.
    const filter = pages.filter((p) => p.key === "board-filter");
    const goTo = pages.filter((p) => p.key !== "board-filter");
    const out: Group[] = [];
    if (askOn && asksQuestion(query)) out.push({ id: "ask", title: "Ask", items: [askItem(workspaceId, query)] });
    const filterFirst = onBoard && !(goTo.length > 0 && found?.query === text && found.companies.length === 0);
    if (filterFirst && filter.length > 0) out.push({ id: "filter", title: "On the board", items: filter });
    if (companies.length > 0) out.push({ id: "companies", title: "Companies", items: companies });
    if (goTo.length > 0) out.push({ id: "pages", title: "Go to", items: goTo });
    if (!filterFirst && filter.length > 0) out.push({ id: "filter", title: "On the board", items: filter });
    return out;
  }, [found, text, query, workspaceId, onBoard, askOn, scoutOn, demo]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const optionId = (index: number) => `${id}-opt-${index}`;
  const current = Math.min(active, Math.max(0, flat.length - 1));
  const searching = text !== "" && found?.query !== text && !failed;
  // Enter pressed while searching, for this text: answered once the results land (onKey).
  const waitEnter = useRef<string | null>(null);
  useEffect(() => {
    const waited = waitEnter.current;
    if (waited === null || searching) return;
    waitEnter.current = null;
    if (waited !== text) return;
    const item = flat.find((i) => i.kind === "company") ?? flat[0];
    if (item) {
      onClose();
      onNavigate(item.href);
    }
  }, [searching, flat, text, onClose, onNavigate]);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    input.current?.focus();
  }, []);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, groups]);

  const run = (item: Item) => {
    onClose();
    onNavigate(item.href);
  };

  const onKey = (event: KeyboardEvent) => {
    // Keep Tab inside the card: the search field and the close button are the only stops.
    if (event.key === "Tab") {
      const stops = Array.from(dialog.current?.querySelectorAll<HTMLElement>("input, button:not([disabled])") ?? []);
      if (stops.length === 0) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (event.target !== input.current) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(flat.length === 0 ? 0 : (current + 1) % flat.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(flat.length === 0 ? 0 : (current - 1 + flat.length) % flat.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // Typed text whose company results are still on the way, with nothing picked by the arrows:
      // wait for them, then open the first company found (or the top row if none is found), so a
      // fast Enter never filters the board when a company was meant.
      if (searching && current === 0) {
        waitEnter.current = text;
        return;
      }
      const item = flat[current];
      if (item) run(item);
    }
  };

  const total = flat.length;
  const starts = groups.map((_, g) => groups.slice(0, g).reduce((n, x) => n + x.items.length, 0));
  return (
    <dialog
      ref={dialog}
      className="lg-pal"
      aria-label="Search and go to"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      onKeyDown={onKey}
    >
      <div className="lg-pal-card">
        <div className="lg-pal-field">
          <SearchIcon size={20} />
          <label className="lg-sr" htmlFor={`${id}-input`}>
            Search companies or pages
          </label>
          <input
            ref={input}
            id={`${id}-input`}
            type="text"
            role="combobox"
            className="lg-pal-input"
            placeholder={coarse ? "Search" : "Search companies or pages"}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={total > 0 ? optionId(current) : undefined}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
          {coarse ? (
            <button type="button" className="lg-pal-cancel lg-linkbtn" onClick={onClose}>
              Cancel
            </button>
          ) : (
            <button type="button" className="lg-pal-close" onClick={onClose} aria-label="Close search">
              <span aria-hidden="true">Esc</span>
            </button>
          )}
        </div>

        <div id={`${id}-list`} ref={list} role="listbox" aria-label="Results" className="lg-pal-list" tabIndex={-1}>
          {groups.map((group, g) => (
            <div key={group.id} role="group" aria-labelledby={`${id}-g-${group.id}`}>
              <p id={`${id}-g-${group.id}`} className="lg-pal-head lg-tag">
                {group.title}
              </p>
              {group.items.map((item, n) => {
                const i = starts[g] + n;
                return (
                  <div
                    key={item.key}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === current}
                    data-index={i}
                    data-active={i === current || undefined}
                    className="lg-pal-opt"
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={() => run(item)}
                  >
                    <span className="lg-pal-ico">{item.kind === "company" ? <StageGlyph stage={item.company.stage} size={18} /> : item.icon}</span>
                    <span className="lg-pal-main">
                      {item.kind === "company" ? (
                        <>
                          <span className="lg-pal-title">
                            {item.company.name}
                            {item.company.sample && <SampleTag />}
                          </span>
                          <span className="lg-pal-sub">
                            {STAGE_LABELS[item.company.stage]}
                            {item.company.matchedOn === "name" ? "" : `, matched on ${item.company.matchedOn === "contact" ? "a contact" : item.company.matchedOn}`}
                          </span>
                        </>
                      ) : (
                        <span className="lg-pal-title">{item.label}</span>
                      )}
                    </span>
                    <span className="lg-pal-meta">
                      {item.kind === "company" ? <DueMark company={item.company} /> : <span className="lg-muted">{item.hint}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
          {searching && (
            <p className="lg-pal-none lg-pal-searching" role="status">
              Searching companies...
            </p>
          )}
          {failed && <p className="lg-pal-none">Company search did not answer. The pages above still work.</p>}
          {!searching && !failed && text !== "" && found?.query === text && found.companies.length === 0 && (
            <p className="lg-pal-none">No company matches &ldquo;{text}&rdquo;. Try part of a name, a website, an industry or a contact.</p>
          )}
        </div>

        <p className="lg-sr" role="status" aria-live="polite">
          {text && found?.query === text ? `${found.companies.length} ${found.companies.length === 1 ? "company" : "companies"} found` : ""}
        </p>

        {showLegend && (
        <div className="lg-pal-foot">
          <span>
            <kbd>Up</kbd> <kbd>Down</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> opens
          </span>
          <span>
            <kbd>Esc</kbd> closes
          </span>
          <span className="lg-pal-foot-end">
            <kbd>{shortcut}</kbd> opens this from any page
          </span>
        </div>
        )}
      </div>
    </dialog>
  );
}

// When a company's follow-up is due, with the same levels the queue uses. Closed companies have none.
// The search worked out the days on the server from the database clock, never the browser's.
function DueMark({ company }: { company: FoundCompany }) {
  if (TERMINAL_STAGES.includes(company.stage) || company.days === null || company.dueOn === null) return <span className="lg-muted">No follow-up</span>;
  return <OverdueMark days={company.days} dueOn={company.dueOn} size={14} />;
}
