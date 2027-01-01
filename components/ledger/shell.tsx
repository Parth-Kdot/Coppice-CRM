"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AiDraftIcon, BoardIcon, CapsuleIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, FactsIcon, ImportIcon, MoreIcon, PlusIcon, QueueIcon, SearchIcon, SettingsIcon, SproutIcon, StatsIcon } from "./icons";
import { LogoMark } from "@/components/brand/logo";
import { lastBoardUrl } from "./board-dom";
import { HoverLink } from "./hover-link";
import { rememberWorkspace } from "./opened-workspace";
import { PaletteProvider, SearchBar, usePalette } from "./palette";
import { useNoteLane } from "./providers";
import { initialsOf, UserMenu, UserMenuPanel, type Me } from "./user-menu";
import { WorkspaceSwitcher, type WorkspaceChoice } from "./workspace-switcher";
import "./shell.css";

// The shell every signed-in workspace page sits in: a spine with every page as a labelled tab, in
// four groups (see navGroups), and the account button; one header (the workspace name as a
// switcher, and the search that opens the palette); and the page. Feedback is written in a fixed
// lane at the bottom that is empty when idle. On a phone the spine gives way to a bottom bar:
// Queue, Board, Search, + Add (Add a company and the Add group) and More (the account, then the
// Insights and Setup groups). A company page lights the list it was opened from.

type Screen = "queue" | "board" | "company" | "newCompany" | "import" | "prospects" | "facts" | "stats" | "ask" | "capsule" | "settings" | "other";

function screenOf(pathname: string, workspaceId: string): Screen {
  const rest = pathname.slice(`/${workspaceId}`.length).replace(/\/+$/, "");
  if (rest === "") return "queue";
  if (rest === "/board") return "board";
  if (rest === "/companies/new") return "newCompany";
  if (rest.startsWith("/companies/")) return "company";
  if (rest === "/import") return "import";
  if (rest === "/prospects") return "prospects";
  if (rest === "/facts") return "facts";
  if (rest === "/stats") return "stats";
  if (rest === "/ask") return "ask";
  if (rest === "/capsule") return "capsule";
  if (rest === "/settings") return "settings";
  // Any other address (the workspace 404): no tab lights.
  return "other";
}

// ----- The list tab a company page lights: the one you came from (sessionStorage, per tab) -----

const LIST_KEY = "lg-list-tab";
type ListTab = "queue" | "board";
// Nothing stored (a new tab): a page loaded from the board (the referrer says so) belongs to the
// board; one opened straight from a link belongs to the queue, the home page.
const fromBoardReferrer = () => {
  try {
    const from = new URL(document.referrer);
    return from.origin === window.location.origin && /^\/[^/]+\/board$/.test(from.pathname);
  } catch {
    return false;
  }
};
const readListTab = (): ListTab => {
  try {
    const stored = window.sessionStorage.getItem(LIST_KEY);
    if (stored) return stored === "board" ? "board" : "queue";
  } catch {
    // Storage blocked: fall back to the referrer.
  }
  return fromBoardReferrer() ? "board" : "queue";
};
const subscribeNothing = () => () => undefined;

function useListTab(screen: Screen): ListTab {
  useEffect(() => {
    if (screen !== "queue" && screen !== "board") return;
    try {
      window.sessionStorage.setItem(LIST_KEY, screen);
    } catch {
      // Storage blocked: company pages light Queue.
    }
  }, [screen]);
  return useSyncExternalStore(subscribeNothing, readListTab, () => "queue");
}

// The company page's way back: to the list the spine lights (the one you came from), so the two
// always agree.
// Back to the board goes to the column the phone was showing (board-dom.ts lastBoardUrl).
export function BackToList({ workspaceId, className, icon }: { workspaceId: string; className?: string; icon?: ReactNode }) {
  const tab = useSyncExternalStore(subscribeNothing, readListTab, () => "queue" as ListTab);
  const boardHref = useSyncExternalStore(
    subscribeNothing,
    () => lastBoardUrl(workspaceId),
    () => `/${workspaceId}/board`,
  );
  return (
    <HoverLink href={tab === "board" ? boardHref : `/${workspaceId}`} className={className}>
      {icon}
      {tab === "board" ? "Board" : "Queue"}
    </HoverLink>
  );
}

// ----- The map: one set of groups for the spine and the phone -----

// Work (Queue, Board), Add (Import, Find prospects), Insights (Template stats, Ask Coppice, Time
// Capsule) and Setup (Facts, Settings). The spine shows every group. The phone keeps Queue and
// Board in its bar, the Add group (with Add a company first) in the Add sheet, and Insights and
// Setup in the More sheet under the same headings. Ask Coppice shows only while AI is on for the
// workspace, and Find prospects only while AI is on and the Scout switch is on (lib/features.ts).
// A direct visit to a hidden page still works; it just has no tab to light.
type NavItem = {
  key: Screen;
  // The spine's short label, and the full name the phone's sheets and screen readers use.
  label: string;
  name: string;
  path: string;
  icon: ReactNode;
  tour: string;
};
type NavGroup = { key: "work" | "add" | "insights" | "setup"; label: string; items: NavItem[] };

function navGroups({ askOn, scoutOn }: { askOn: boolean; scoutOn: boolean }): NavGroup[] {
  return [
    {
      key: "work",
      label: "Work",
      items: [
        { key: "queue", label: "Queue", name: "Queue", path: "", icon: <QueueIcon />, tour: "nav-queue" },
        { key: "board", label: "Board", name: "Board", path: "/board", icon: <BoardIcon />, tour: "nav-board" },
      ],
    },
    {
      key: "add",
      label: "Add",
      items: [
        { key: "import", label: "Import", name: "Import a spreadsheet", path: "/import", icon: <ImportIcon />, tour: "nav-import" },
        ...(askOn && scoutOn
          ? [{ key: "prospects" as const, label: "Prospects", name: "Find prospects", path: "/prospects", icon: <SproutIcon size={20} />, tour: "nav-prospects" }]
          : []),
      ],
    },
    {
      key: "insights",
      label: "Insights",
      items: [
        { key: "stats", label: "Stats", name: "Stats", path: "/stats", icon: <StatsIcon />, tour: "nav-stats" },
        ...(askOn ? [{ key: "ask" as const, label: "Ask", name: "Ask Coppice", path: "/ask", icon: <AiDraftIcon />, tour: "nav-ask" }] : []),
        { key: "capsule", label: "Capsule", name: "Time Capsule", path: "/capsule", icon: <CapsuleIcon />, tour: "nav-capsule" },
      ],
    },
    {
      key: "setup",
      // The same word for owners and officers: the workspace's own pages, whoever can change them.
      label: "Workspace",
      items: [
        { key: "facts", label: "Fact sheet", name: "Fact sheet", path: "/facts", icon: <FactsIcon />, tour: "nav-facts" },
        { key: "settings", label: "Settings", name: "Settings", path: "/settings", icon: <SettingsIcon />, tour: "nav-settings" },
      ],
    },
  ];
}

// The spine tab a screen lights. A company page has no tab of its own, and neither has
// the Add a company form, so they light the list the visitor came from (Queue or Board), the same one
// their "Back to" link names (BackToList): the spine and the breadcrumb always agree.
function litTab(screen: Screen, list: ListTab): Screen {
  return screen === "company" || screen === "newCompany" ? list : screen;
}

// A tab dims and pulses while its page is on the way (useLinkStatus), so a slow click is never silent.
function TabPending() {
  const { pending } = useLinkStatus();
  return <span className="lg-tab-pend" data-pending={pending || undefined} aria-hidden="true" />;
}

// The spine: every group, the first without a heading (Queue and Board need no introduction).
// `onTab`: the page shown is the lit tab's own page (false on a company page, which lights a list tab
// without being it, so aria-current never names that list there).
function SpineTabs({ workspaceId, groups, lit, onTab = true }: { workspaceId: string; groups: NavGroup[]; lit: Screen; onTab?: boolean }) {
  // The tab just clicked lights at once, before its page arrives, so the click is never silent and
  // the spine agrees with the skeleton that shows. It holds only while the address is the one it was
  // clicked on: once the new page's address lands, the real tab takes over.
  const pathname = usePathname();
  const [going, setGoing] = useState<{ key: string; from: string } | null>(null);
  // Dropped as soon as the address changes, so coming Back to the page it was clicked on doesn't
  // light the other tab again.
  if (going && going.from !== pathname) setGoing(null);
  const shown = going && going.from === pathname ? going.key : lit;
  return (
    <div className="lg-tabs">
      {groups.map((group) => {
        const labelled = group.key !== "work";
        return (
          <div key={group.key} className="lg-tabgroup">
            {labelled && (
              <p className="lg-tabgroup-label" id={`lg-nav-${group.key}`}>
                {group.label}
              </p>
            )}
            <ul aria-labelledby={labelled ? `lg-nav-${group.key}` : undefined} aria-label={labelled ? undefined : group.label}>
              {group.items.map((item) => (
                <li key={item.key}>
                  <HoverLink
                    href={`/${workspaceId}${item.path}`}
                    className="lg-tab"
                    aria-current={lit === item.key && onTab ? "page" : undefined}
                    data-lit={shown === item.key || undefined}
                    data-dim={(shown !== lit && lit === item.key) || undefined}
                    aria-label={item.name === item.label ? undefined : item.name}
                    data-tour={item.tour}
                    onClick={(event) => {
                      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      if (item.key !== lit) setGoing({ key: item.key, from: pathname });
                    }}
                  >
                    {item.icon}
                    <span className="lg-tab-label">{item.label}</span>
                    <TabPending />
                  </HoverLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

// ----- After a route change, focus goes to the new page's heading -----

// Waits for the page's h1 (a loading skeleton may come first), unless the person has moved focus
// on meanwhile. Skipped on the first load. When the address has a hash ("#log-outreach") that
// part of the page takes focus instead (the browser has already scrolled to it).
function useFocusHeadingOnRouteChange(pathname: string) {
  // The path last handled: the first load (and React's development double run of effects) is not a change.
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const start = document.activeElement;
    let frames = 0;
    let raf = 0;
    const attempt = () => {
      const active = document.activeElement;
      if (active && active !== start && active !== document.body) return;
      // The onboarding tour moved to this page and its card has focus: leave it there.
      if (active?.closest("[data-tour-card]")) return;
      const target = (hash && document.getElementById(hash)) || document.querySelector<HTMLElement>("#main h1");
      if (target) {
        if (!target.hasAttribute("tabindex") && !target.matches("a[href], button, input, select, textarea, summary")) target.tabIndex = -1;
        target.focus({ preventScroll: true });
        return;
      }
      // About three seconds at 60 frames a second, then the main region itself.
      if (++frames < 180) raf = requestAnimationFrame(attempt);
      else document.getElementById("main")?.focus({ preventScroll: true });
    };
    raf = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(raf);
  }, [pathname]);
}

// ----- The short-lived copy of the session -----

// lib/auth.ts keeps a signed copy of the session in a cookie for five minutes, which spares every page
// two database reads. Only a request to the auth routes or a server action can write a cookie, never a
// page, so for someone only reading it ran out and stayed out. While a workspace is open and in view,
// ask for a new copy a little before that. The server checks the real session each time it makes one.
const SESSION_COPY_MS = 4 * 60_000;
const SESSION_KEY = "lg-session-copy";
function useSessionCopy() {
  useEffect(() => {
    const renew = () => {
      if (document.visibilityState !== "visible") return;
      try {
        if (Date.now() - Number(window.sessionStorage.getItem(SESSION_KEY) ?? 0) < SESSION_COPY_MS) return;
        window.sessionStorage.setItem(SESSION_KEY, String(Date.now()));
      } catch {
        return; // Storage blocked: pages read the session from the database, as they can.
      }
      fetch("/api/auth/get-session?disableCookieCache=true", { credentials: "same-origin" })
        .then((response) => response.arrayBuffer()) // read to the end, so the connection is free again
        .catch(() => undefined);
    };
    renew();
    const timer = window.setInterval(renew, 30_000);
    document.addEventListener("visibilitychange", renew);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", renew);
    };
  }, []);
}

// ----- Phone: a bottom sheet (the + Add sheet and the More sheet) -----

function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <dialog
      className="lg-more-sheet"
      aria-label={label}
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="lg-more-body">
        <div className="lg-more-head">
          <h2 className="lg-h3">{label}</h2>
          <button type="button" className="lg-btn lg-btn-sm" onClick={onClose} aria-label="Close this sheet">
            <CloseIcon size={16} />
            Close
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type SheetLink = { key: string; label: string; path: string; icon: ReactNode; screens: Screen[] };
type SheetGroup = { key: string; label: string; links: SheetLink[] };

const toSheetLink = (item: NavItem): SheetLink => ({ key: item.key, label: item.name, path: item.path, icon: item.icon, screens: [item.key] });

// A link in a sheet: the sheet stays open with the row pulsing (TabPending) until the new page is
// in, then closes as the shell moves focus to that page's heading. A tap on the page you are
// already on just closes the sheet.
// The tapped row says so at once ("Opening...", the other rows dimmed), so a slow page never looks
// like an ignored tap.
function SheetRow({ link, href, current, onSame }: { link: SheetLink; href: string; current: boolean; onSame: () => void }) {
  const [opening, setOpening] = useState(false);
  return (
    <li>
      <HoverLink
        href={href}
        className="lg-more-link"
        aria-current={current ? "page" : undefined}
        data-opening={opening || undefined}
        onClick={(event) => {
          if (current) return onSame();
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          setOpening(true);
        }}
      >
        {link.icon}
        <span>{link.label}</span>
        {opening ? (
          <em className="lg-more-opening">Opening...</em>
        ) : (
          <ChevronRightIcon size={18} />
        )}
        <TabPending />
      </HoverLink>
    </li>
  );
}

function PhoneTabs({
  workspaceId,
  workspaceName,
  screen,
  groups,
  me,
  demo,
  accountItems,
}: {
  workspaceId: string;
  workspaceName: string;
  screen: Screen;
  groups: NavGroup[];
  me: Me;
  demo: boolean;
  accountItems?: ReactNode;
}) {
  const pathname = usePathname();
  const { open } = usePalette();
  const [sheet, setSheet] = useState<"add" | "more" | null>(null);
  const [account, setAccount] = useState(false);
  // A new page has arrived: any open sheet closes (adjusted while rendering, so no extra pass).
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setSheet(null);
    setAccount(false);
  }
  const addButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const href = (path: string) => `/${workspaceId}${path}`;
  // The bar lights the list a company page came from; the Add a company form lights Add instead.
  const list = useSyncExternalStore(subscribeNothing, readListTab, () => "queue" as ListTab);
  const lit = screen === "newCompany" ? screen : litTab(screen, list);
  const group = (key: NavGroup["key"]) => groups.find((g) => g.key === key) as NavGroup;
  const [queueTab, boardTab] = group("work").items;

  // The Add sheet: Add a company, then the spine's Add group. The queue's own Add menu offers the same.
  const addLinks: SheetLink[] = [
    { key: "new", label: "Add a company", path: "/companies/new", icon: <PlusIcon />, screens: ["newCompany"] },
    ...group("add").items.map(toSheetLink),
  ];
  // The More sheet: the spine's Insights and Setup groups, under the same headings.
  const moreGroups: SheetGroup[] = (["insights", "setup"] as const).map((key) => ({ key, label: group(key).label, links: group(key).items.map(toSheetLink) }));
  const addActive = addLinks.some((l) => l.screens.includes(screen));
  const moreActive = moreGroups.some((g) => g.links.some((l) => l.screens.includes(screen)));

  const close = () => {
    const back = sheet === "add" ? addButton.current : moreButton.current;
    setSheet(null);
    setAccount(false);
    requestAnimationFrame(() => back?.focus());
  };
  // A link was followed from the account panel, or the page shown was tapped: the sheet goes.
  const leave = () => {
    setSheet(null);
    setAccount(false);
  };

  const tabLink = (tab: NavItem) => (
    <li>
      <HoverLink
        href={href(tab.path)}
        className="lg-tabbar-item"
        // A company page is not the list it came from: that tab is only outlined
        // (data-from), so the bar never says you are on the queue while you are on a company.
        aria-current={lit === tab.key && screen !== "company" ? "page" : undefined}
        data-from={lit === tab.key && screen === "company" ? "" : undefined}
        data-tour={tab.tour}
      >
        {tab.icon}
        <span className="lg-tab-label">{tab.label}</span>
        <TabPending />
      </HoverLink>
    </li>
  );
  const sheetLinks = (links: SheetLink[], labelledBy?: string) => (
    <ul className="lg-more-links" aria-labelledby={labelledBy}>
      {links.map((l) => (
        <SheetRow key={l.key} link={l} href={href(l.path)} current={l.screens.includes(screen)} onSame={leave} />
      ))}
    </ul>
  );

  return (
    <>
      <nav className="lg-tabbar" aria-label="Workspace, phone">
        <ul>
          {tabLink(queueTab)}
          {tabLink(boardTab)}
          <li>
            <button type="button" className="lg-tabbar-item" onClick={open} aria-haspopup="dialog" data-tour="search-tab">
              <SearchIcon />
              <span className="lg-tab-label">Search</span>
            </button>
          </li>
          <li>
            <button
              ref={addButton}
              type="button"
              className="lg-tabbar-item"
              aria-haspopup="dialog"
              aria-expanded={sheet === "add"}
              aria-current={addActive ? "page" : undefined}
              data-tour="tab-add"
              onClick={() => setSheet("add")}
            >
              <PlusIcon />
              <span className="lg-tab-label">Add</span>
            </button>
          </li>
          <li>
            <button
              ref={moreButton}
              type="button"
              className="lg-tabbar-item"
              aria-haspopup="dialog"
              aria-expanded={sheet === "more"}
              aria-current={moreActive ? "page" : undefined}
              data-tour="tab-more"
              onClick={() => setSheet("more")}
            >
              <MoreIcon />
              <span className="lg-tab-label">More</span>
            </button>
          </li>
        </ul>
      </nav>
      {sheet === "add" && (
        <Sheet label="Add" onClose={close}>
          {sheetLinks(addLinks)}
        </Sheet>
      )}
      {sheet === "more" && (
        <Sheet label="More" onClose={close}>
          <div className="lg-acct">
            <button
              type="button"
              className="lg-acct-row"
              aria-expanded={account}
              aria-controls="lg-acct-panel"
              data-tour="account-menu"
              onClick={() => setAccount((v) => !v)}
            >
              <span className="lg-acct-initials" aria-hidden="true">
                {initialsOf(me.name)}
              </span>
              <span className="lg-acct-text">
                <span className="lg-acct-name lg-trunc">{me.name}</span>
                <span className="lg-acct-ws lg-trunc">{workspaceName}</span>
              </span>
              <ChevronDownIcon size={18} className="lg-acct-chev" />
              <span className="lg-sr">, account</span>
            </button>
            <div id="lg-acct-panel" className="lg-acct-panel" hidden={!account}>
              <UserMenuPanel me={me} showName={false} showSwitch={!demo} onClose={leave} extraItems={accountItems} />
            </div>
          </div>
          {moreGroups.map((g) => (
            <div key={g.key} className="lg-more-group">
              <h3 className="lg-more-group-label" id={`lg-more-${g.key}`}>
                {g.label}
              </h3>
              {sheetLinks(g.links, `lg-more-${g.key}`)}
            </div>
          ))}
        </Sheet>
      )}
    </>
  );
}

// The lane margin notes are written in: fixed at the bottom of the page column, empty when idle.
function NoteLane() {
  const setLane = useNoteLane();
  return <div className="lg-notes-lane" ref={setLane} aria-live="polite" aria-atomic="false" />;
}

export type ShellProps = {
  workspaceId: string;
  workspaceName: string;
  // The person's workspaces, for the header's switcher (at most 20).
  workspaces: WorkspaceChoice[];
  // "2026-27": the board year the book is for, printed after the workspace name like a volume.
  volume?: string;
  // One of the try-it copies (lib/demo/create.ts): a strip over every page says so, and a small
  // "Demo" mark sits after the name.
  demo?: boolean;
  me: Me;
  // Drawn after the shell, inside the palette's provider (the onboarding tour).
  overlay?: ReactNode;
  // Extra rows in the account menu and the phone's account row ("Replay the basics").
  accountItems?: ReactNode;
  // AI is on for the workspace: the spine, the More sheet and the search link to Ask Coppice.
  askOn?: boolean;
  // The Scout switch (lib/features.ts, read on the server): with AI on too, the spine, the Add
  // sheet and the search link to Find prospects.
  scoutOn?: boolean;
  // Owner-only parts of Settings are offered in the palette to owners alone.
  isOwner?: boolean;
  children: ReactNode;
};

export function WorkspaceShell({ workspaceId, workspaceName, workspaces, volume, demo = false, me, overlay, accountItems, askOn = false, scoutOn = false, isOwner = false, children }: ShellProps) {
  const pathname = usePathname();
  const screen = screenOf(pathname, workspaceId);
  // Remembers the list last shown, for a company page's "Back to" link (BackToList), and lights
  // that list's tab on a company page.
  const list = useListTab(screen);
  const lit = litTab(screen, list);
  const groups = navGroups({ askOn, scoutOn });
  const queueHref = `/${workspaceId}`;
  useFocusHeadingOnRouteChange(pathname);
  useEffect(() => rememberWorkspace(workspaceId), [workspaceId]);
  useSessionCopy();

  return (
    <PaletteProvider workspaceId={workspaceId} isOwner={isOwner} askOn={askOn} scoutOn={scoutOn} demo={demo}>
      <div className="lg-shell">
        <a className="lg-skip" href="#main">
          Skip to content
        </a>

        <nav className="lg-spine" aria-label="Workspace">
          <div className="lg-spine-mark">
            <HoverLink href={queueHref} aria-label="Coppice, back to the queue">
              <LogoMark size={44} />
            </HoverLink>
          </div>
          <SpineTabs workspaceId={workspaceId} groups={groups} lit={lit} onTab={screen !== "company" && screen !== "newCompany"} />
          <UserMenu me={me} placement="spine" showSwitch={!demo} extraItems={accountItems} />
        </nav>

        <PhoneTabs workspaceId={workspaceId} workspaceName={workspaceName} screen={screen} groups={groups} me={me} demo={demo} accountItems={accountItems} />

        <div className="lg-pagecol">
          {demo && (
            // Every page of a try-it copy says so, on a phone too, with the way to a real workspace.
            <div className="lg-demo-strip" role="note">
              <p>Demo workspace with made-up companies. Nothing here is kept.</p>
              <Link href="/signin" className="lg-demo-strip-link">
                Sign in with Google to start yours
              </Link>
            </div>
          )}
          <header className="lg-head">
            <div className="lg-bar">
              <HoverLink href={queueHref} className="lg-bar-mark" aria-label="Coppice, back to the queue">
                <LogoMark size={34} />
              </HoverLink>
              <WorkspaceSwitcher current={workspaceId} name={workspaceName} workspaces={workspaces} variant="bar" />
              <span id="lg-tour-slot-bar" className="lg-tour-slot lg-tour-slot-bar" />
            </div>
            <div className="lg-head-line">
              <div className="lg-book">
                <WorkspaceSwitcher current={workspaceId} name={workspaceName} workspaces={workspaces} />
                {volume && <span className="lg-book-volume">Board year {volume}</span>}
                {demo && <span className="lg-book-demo">Demo</span>}
                <span id="lg-tour-slot" className="lg-tour-slot" />
              </div>
              <SearchBar />
            </div>
          </header>

          <main id="main" tabIndex={-1} className="lg-main">
            {children}
          </main>

          <NoteLane />
        </div>
      </div>
      {overlay}
    </PaletteProvider>
  );
}
