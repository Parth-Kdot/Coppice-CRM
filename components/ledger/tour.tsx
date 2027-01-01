"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { previewImport, runImport } from "@/app/(app)/[workspaceId]/import/actions";
import { loadTourCompany, saveTourProgress } from "@/app/(app)/[workspaceId]/onboarding-actions";
import { SAMPLE_COUNT } from "@/lib/import-sample";
import {
  aiSteps,
  anchorSelector,
  basicsPending,
  basicsSteps,
  resumeIndex,
  ROUTE_LABELS,
  type TourName,
  type TourRole,
  type TourRoute,
  type TourStep,
  type TryNext,
} from "@/lib/onboarding-steps";
import { focusSoon } from "./focus";
import { ChevronRightIcon } from "./icons";
import { Tick } from "./marks";
import { celebrate, completeStamp, prefersReducedMotion } from "./motion-kit";
import { useNotify } from "./providers";
import { useDates } from "./time-zone";
import { Drawing } from "./tour-art";
import { runDemo, spotOf, spotsOf } from "./tour-demo";
import { bandTarget, FOCUSABLE, hasUnsavedInput, inkBoxes, matches, PHONE, pickAnchor, pinned, scrollIntoBand, withoutTourParam } from "./tour-dom";
import { autoOpenView, bestPlace, type Box, isEditable, type Obstacle, placeCard } from "./tour-logic";
import "./tour.css";

// The onboarding tours, drawn over the real app (the card lists are lib/onboarding-steps.ts).
// Loaded with next/dynamic by tour-gate.tsx only when a tour is due or was asked for, so an
// ordinary page load never downloads it.
//
//   Welcome    A native modal <dialog> (focus trapped), shown once on the first full page load in a
//              workspace. "Take the 2-minute tour" goes to the queue (opened on another page, a link
//              someone shared, it stays on that page). "Skip for now" ("Look around on my own" in a
//              demo copy, where the card says what a demo is), or Escape, folds it into the pill
//              ("Basics · Start"), remembered like Hide, so nobody is stuck in front of it.
//   Coach card Every later card: a non-modal role=dialog beside the highlighted real control (a 3px
//              moss outline, no scrim, the page stays usable). Back, Next, Hide; Escape, like Hide,
//              folds it into the Resume pill on every card of both tours. Each card takes focus
//              on its title; "Show me" hands focus to the real control; Alt+T brings focus back to
//              the card from anywhere. Next stays in one place on every card. On a phone it is a
//              bottom sheet above the tab bar; the page gets room at its end for the sheet, so the
//              control can always be scrolled into the space above it.
//   Pill       "Basics 3 of 7 · Resume", bottom left (above the tab bar on a phone). Hide is saved:
//              later page loads show only the pill until the person resumes.
//
// It never interrupts work: it opens by itself only on a full page load and only when no dialog
// is open and no text field has focus; it moves to another page only when you press a tour button,
// and not then if the page has typed-in input; it never takes focus from a field being typed in.
// Progress is saved card by card (onboarding-actions.ts); a replay of the basics saves nothing.

export type TourProgress = {
  basicsStep: number;
  basicsDone: boolean;
  basicsRole: TourRole | null;
  aiStep: number;
  aiDone: boolean;
  aiDismissed: boolean;
  // Hide was pressed on the basics: open as the pill, not the card.
  basicsHidden: boolean;
};

export type TourProps = {
  workspaceId: string;
  workspaceName: string;
  // A try-it copy: how long until it is deleted, as words ("3 hours"). The first card says what a demo is.
  demoLifetime?: string;
  role: TourRole;
  empty: boolean;
  aiConfigured: boolean;
  aiOn: boolean;
  mcpOn: boolean;
  // The Who to contact brief is shown (lib/features.ts); off leaves its card out of the AI tour.
  researchOn?: boolean;
  claimWindowDays: number;
  // Every company here came from the sample sheet.
  samplesOnly?: boolean;
  progress: TourProgress;
  // The basics were due at the first full page load: open them (or the pill) by themselves.
  autoStart: boolean;
  // "Replay the basics" / "AI tour" from the account menu (?tour=), a new id each time.
  request: { tour: TourName; id: number } | null;
  // The AI tour is still on offer from the basics' last card: it waits as the "AI tour · Start" pill.
  offerAi?: boolean;
};

type Run = {
  tour: TourName;
  index: number;
  replay: boolean;
  // Non-zero: this card was reached by a tour button, so the tour may go to the card's page.
  // A fresh number each time, so the same card reached twice navigates twice.
  nav: number;
  // Started from the account menu (?tour=): the first move replaces that address instead of
  // adding to the history, so Back doesn't start the tour again.
  fromRequest?: boolean;
  // Waiting as the offer pill: pressing it starts the tour (and goes to its first page).
  offer?: boolean;
};

type View = "waiting" | "card" | "pill" | "closed";

// Alt+T (Option+T on a Mac) moves focus back to the card, or opens it from the pill.
const isTourKey = (event: KeyboardEvent) => event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyT";

let navCounter = 0;
const nextNav = () => ++navCounter;

export function Tour(props: TourProps) {
  const { workspaceId, workspaceName, demoLifetime, role, empty, aiConfigured, aiOn, mcpOn, researchOn = true, claimWindowDays, request } = props;
  const router = useRouter();
  const pathname = usePathname();
  const notify = useNotify();
  const dates = useDates();
  const titleId = useId();
  const bodyId = useId();

  // The welcome in an empty workspace: loading the sample companies so the tour has real rows.
  const [samples, setSamples] = useState<{ state: "idle" | "loading" | "waiting" } | { state: "error"; error: string }>({ state: "idle" });
  const samplesOnly = !!props.samplesOnly || samples.state === "waiting";
  const [progress, setProgress] = useState<TourProgress>(props.progress);
  const [autoStart] = useState(props.autoStart);
  const upgrade = progress.basicsDone && progress.basicsRole === "member" && role === "owner";
  const aiList = useMemo(
    () => aiSteps({ role, aiConfigured, aiOn, mcpOn, empty, researchOn, demo: !!demoLifetime }),
    [role, aiConfigured, aiOn, mcpOn, empty, researchOn, demoLifetime],
  );
  const aiCards = aiList.filter((s) => s.kind === "coach").length;
  const basicsList = useMemo(
    () => basicsSteps({ role, empty, basicsRole: progress.basicsDone ? progress.basicsRole : null, claimWindowDays, aiCards, aiConfigured, aiOn, demo: !!demoLifetime, samplesOnly }),
    [samplesOnly, role, empty, progress.basicsDone, progress.basicsRole, claimWindowDays, aiCards, aiConfigured, aiOn, demoLifetime],
  );

  const [run, setRun] = useState<Run | null>(() =>
    autoStart
      ? { tour: "basics", index: resumeIndex(basicsList, upgrade ? 0 : progress.basicsStep), replay: false, nav: 0 }
      : props.offerAi
        ? { tour: "ai", index: resumeIndex(aiList, progress.aiStep), replay: false, nav: 0, offer: true }
        : null,
  );
  const [view, setView] = useState<View>(autoStart ? "waiting" : props.offerAi ? "pill" : "closed");
  // The page the tour opened on by itself, when that was not the queue (a shared link): Start then
  // stays on it.
  const [deepLink] = useState(() => autoStart && pathname.slice(`/${workspaceId}`.length).replace(/\/+$/, "") !== "");
  const [handled, setHandled] = useState(0);
  const [companyId, setCompanyId] = useState<string | null | undefined>(undefined);
  const [found, setFound] = useState<{ key: string; el: HTMLElement | null } | null>(null);

  // A tour asked for from the account menu (adjusting state while rendering, not in an effect).
  if (request && request.id !== handled) {
    setHandled(request.id);
    if (request.tour === "basics") {
      const pending = basicsPending({ basicsDoneAt: progress.basicsDone || null, basicsRole: progress.basicsRole }, role);
      // Asked for by name (the first-run "Take the 2-minute tour" link, the account menu): it starts
      // at the first card, not at the welcome that asks the same question again.
      // An empty workspace starts at the welcome instead, which offers the sample companies first.
      const firstCoach = empty ? 0 : Math.max(0, basicsList.findIndex((s) => s.kind === "coach"));
      const index = pending ? Math.max(firstCoach, resumeIndex(basicsList, upgrade ? 0 : progress.basicsStep)) : firstCoach;
      setRun({ tour: "basics", index, replay: !pending, nav: -request.id, fromRequest: true });
    } else {
      setRun({ tour: "ai", index: progress.aiDone ? 0 : resumeIndex(aiList, progress.aiStep), replay: progress.aiDone, nav: -request.id, fromRequest: true });
    }
    setView("card");
  }

  const steps = run?.tour === "ai" ? aiList : basicsList;
  const index = run ? Math.min(run.index, steps.length - 1) : 0;
  const step: TourStep | null = run ? steps[index] : null;
  const stepKey = run && step ? `${run.tour}:${index}:${step.key}` : "";
  const firstCoach = steps.findIndex((s) => s.kind === "coach");
  // The count and the pips cover the coach cards only: the welcome and the done card are not steps
  // of their own, so the first card reads "1 of 7" and the AI tour's count matches the done card's.
  const coachTotal = steps.filter((s) => s.kind === "coach").length;
  const coachNumber = Math.max(1, index - Math.max(0, firstCoach) + 1);
  // A company-page card with no company to show (none open, or all held by others): it stays put.
  const noCompany = step?.route === "company" && companyId === null;

  const cardRef = useRef<HTMLDivElement>(null);
  const resumeRef = useRef<() => void>(() => {});
  const nextRef = useRef<() => void>(() => {});
  const titleRef = useRef<HTMLHeadingElement>(null);
  const welcomeRef = useRef<HTMLDialogElement>(null);
  const navDone = useRef(0);
  const opened = useRef("");
  // The reward for moving on: the pip of the card just finished gets a stamp, and reaching the last
  // card celebrates its seal. Set by Next, played once the new card is drawn.
  const stampPip = useRef<number | null>(null);
  const finished = useRef(false);
  const sealRef = useRef<HTMLSpanElement>(null);
  // "Show me": the act-out running now (tour-demo.ts), stopped by anything the person does.
  const demoRef = useRef<AbortController | null>(null);
  const [demoing, setDemoing] = useState(false);
  // The card whose Show me finished: its tip lights up as the "your turn" line.
  const [shown, setShown] = useState("");
  // Phone: the card whose one-line tip was opened.
  const [tipOpen, setTipOpen] = useState("");
  // A preview card's Show me: the drawing of what pressing the button gives you plays in the card
  // (a new run number replays it).
  const [preview, setPreview] = useState<{ key: string; run: number } | null>(null);
  // The claim card saw a real claim: it says so instead of asking for one.
  const [claimed, setClaimed] = useState<{ key: string; name: string; until: string } | null>(null);
  // While a claim settles, the tour doesn't scroll, and the page keeps its place.
  const holdScroll = useRef("");
  // The card that stopped waiting for its page or its control (see `waiting` below).
  const [waited, setWaited] = useState("");
  // The card whose title last took focus (a card that waited for its page takes it again on arrival).
  const focusedKey = useRef("");
  // The ring drawn around the highlighted control (a fixed box over the page, so its spacing is the
  // same on every control and nothing it sits in can clip it).
  const ringRef = useRef<HTMLDivElement | null>(null);

  const base = `/${workspaceId}`;
  const onRoute = useCallback(
    (route: TourRoute): boolean => {
      const rest = pathname.slice(base.length).replace(/\/+$/, "");
      if (route === "queue") return rest === "";
      if (route === "company") return rest.startsWith("/companies/") && rest !== "/companies/new";
      return rest === `/${route}`;
    },
    [pathname, base],
  );
  const hrefOf = useCallback(
    (route: TourRoute): string | null => {
      if (route === "queue") return base;
      if (route === "company") return companyId ? `${base}/companies/${companyId}` : null;
      return `${base}/${route}`;
    },
    [base, companyId],
  );

  // ----- Saving -----

  const save = useCallback(
    async (tour: TourName, at: number, event: "step" | "done" | "later" | "hide" | "show") => {
      try {
        const result = await saveTourProgress({ workspaceId, tour, step: at, event });
        if (!result.ok) notify(result.error, "error");
        // The account menu's "AI tour · recommended" dot goes once the AI tour is finished.
        // The first-run page stops offering the intro tour once it is taken.
        else if (event === "done" && (tour === "ai" || empty)) router.refresh();
      } catch {
        notify("Could not save your place in the tour.", "error");
      }
    },
    [workspaceId, notify, router, empty],
  );

  const record = (tour: TourName, at: number, event: "step" | "done" | "later" | "hide" | "show") => {
    setProgress((p) => {
      if (event === "later") return { ...p, aiDismissed: true };
      if (event === "hide" || event === "show") return { ...p, basicsHidden: event === "hide" };
      if (tour === "basics") return { ...p, basicsStep: Math.max(p.basicsStep, at), ...(event === "done" ? { basicsDone: true, basicsRole: role } : {}) };
      return { ...p, aiStep: Math.max(p.aiStep, at), ...(event === "done" ? { aiDone: true } : {}) };
    });
    void save(tour, at, event);
  };

  // ----- Moving through the cards -----

  const close = () => {
    const inCard = !!document.activeElement?.closest("[data-tour-card]");
    setView("closed");
    setRun(null);
    // Focus never falls to <body>: back to the page's heading.
    if (inCard) focusSoon("#main h1");
  };

  // Hide (and Escape) folds any card into the pill, so Alt+T or a click brings it back. It is
  // remembered for the basics taken for real (later page loads show the pill); for the AI tour it
  // also means "not now", so the tour isn't offered again by itself.
  const hide = () => {
    if (run?.tour === "basics" && !run.replay && !progress.basicsHidden) record("basics", index, "hide");
    if (run?.tour === "ai" && !run.replay && !progress.aiDone && !progress.aiDismissed) record("ai", index, "later");
    setView("pill");
    focusSoon(".lg-tour-pill");
  };

  const resume = () => {
    if (run?.offer) setRun({ ...run, offer: false, nav: nextNav() });
    if (run?.tour === "basics" && !run.replay && progress.basicsHidden) record("basics", index, "show");
    // Resumed on another page than the card's: nothing is on its way, so the card shows at once with
    // its "Go to" button instead of waiting for that page.
    if (!run?.offer && step?.route && !onRoute(step.route)) setWaited(stepKey);
    setView("card");
  };

  // `stay`: show the card without going to its page (the first card after a welcome on a shared link).
  const goTo = (i: number, stay = false) => {
    if (!run) return;
    const nav = stay ? 0 : nextNav();
    setRun({ ...run, index: i, nav, fromRequest: false });
  };

  const next = () => {
    if (!run || !step) return;
    const i = index + 1;
    if (i >= steps.length) {
      // The last card was a coach card (an owner's one-card invite step): that finishes the basics.
      if (!run.replay) record(run.tour, index, "done");
      close();
      return;
    }
    const target = steps[i];
    if (step.kind === "coach" && target.kind === "coach") stampPip.current = index;
    if (target.kind === "done") finished.current = true;
    if (target.kind === "done") {
      // Reaching the last card finishes the tour. A replay of the basics writes nothing; a replay of
      // the AI tour only records that it was finished.
      if (!run.replay || run.tour === "ai") record(run.tour, i, "done");
    } else if (!run.replay) record(run.tour, i, "step");
    goTo(i, step.kind === "welcome" && deepLink);
  };

  // "Load samples and start the tour": the sample sheet goes through the same import as the
  // first-run page's sample link (lib/import-sample.ts), then the page redraws with the companies in
  // and the tour moves on to the queue once it has them (the effect below).
  const loadSamples = async () => {
    if (samples.state === "loading" || samples.state === "waiting") return;
    setSamples({ state: "loading" });
    const form = new FormData();
    form.set("workspaceId", workspaceId);
    form.set("sample", "1");
    try {
      const preview = await previewImport(null, form);
      if (!preview.ok) return setSamples({ state: "error", error: preview.error });
      form.set("mapping", JSON.stringify(preview.data.mapping));
      form.set("skip", JSON.stringify(preview.data.defaultSkips));
      form.set("seen", JSON.stringify(preview.data.seen));
      const result = await runImport(null, form);
      if (!result.ok) return setSamples({ state: "error", error: result.error });
      setSamples({ state: "waiting" });
      router.refresh();
    } catch {
      setSamples({ state: "error", error: "Couldn't load the samples just now. Start the tour without them, or try again." });
    }
  };

  const back = () => {
    if (index > firstCoach) goTo(index - 1);
  };

  const startAi = () => {
    const nav = nextNav();
    setRun({ tour: "ai", index: progress.aiDone ? 0 : resumeIndex(aiList, progress.aiStep), replay: progress.aiDone, nav });
    setView("card");
  };

  const later = () => {
    if (!progress.aiDone && !progress.aiDismissed && !run?.replay) record("ai", 0, "later");
    close();
  };

  const escape = () => {
    if (!run || !step || step.kind === "welcome") return;
    if (step.kind === "done") return run.tour === "basics" && !progress.aiDone && aiConfigured && aiOn ? later() : close();
    return hide();
  };

  // The done card's ways on: somewhere to go next, and the tour closes.
  const goOn = (href: string) => {
    if (run?.tour === "basics" && !progress.aiDone && aiConfigured && aiOn) later();
    else close();
    router.push(href);
  };

  // A done card's "Try one now" links: somewhere concrete to start, and the tour closes.
  const tryGo = async (to: TryNext["to"]) => {
    if (to === "signin") return goOn("/signin");
    if (to === "ask") return goOn(`${base}/ask`);
    if (to === "new") return goOn(`${base}/companies/new`);
    if (to === "import") return goOn(`${base}/import`);
    if (to === "invite") return goOn(`${base}/settings#set-members`);
    if (to === "draft") {
      let id = companyId;
      if (id === undefined) {
        const result = await loadTourCompany(workspaceId).catch(() => null);
        id = result?.ok ? result.data.companyId : null;
      }
      return goOn(id ? `${base}/companies/${id}#draft-email` : base);
    }
    // Fresh leads: on the queue, opened, the first Claim button focused.
    if (!onRoute("queue")) goOn(base);
    else if (run?.tour === "basics" && !progress.aiDone && aiConfigured && aiOn) later();
    else close();
    // Up to 6 seconds for the queue to arrive.
    let tries = 40;
    const open = () => {
      const fresh = document.getElementById("fresh");
      if (!fresh) {
        if (--tries > 0) window.setTimeout(open, 150);
        return;
      }
      fresh.querySelector<HTMLButtonElement>(':scope > button[aria-expanded="false"]')?.click();
      fresh.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      focusSoon(() => fresh.querySelector<HTMLElement>('[data-tour="queue-claim"] button, button[data-tour="queue-claim"], [data-tour="queue-claim"]'));
    };
    window.setTimeout(open, 60);
  };

  // ----- Effects -----

  // The first full load: open the card, or wait as the pill if something has the person's attention.
  useEffect(() => {
    if (!autoStart) return;
    const raf = requestAnimationFrame(() => {
      const editableFocused = isEditable(document.activeElement as HTMLElement | null);
      const dialogOpen = !!document.querySelector("dialog[open]");
      setView((v) => (v === "waiting" ? (progress.basicsHidden ? "pill" : autoOpenView({ editableFocused, dialogOpen })) : v));
    });
    return () => cancelAnimationFrame(raf);
    // Only at the first load: a Hide pressed later doesn't re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  // Alt+T: from anywhere on the page, focus goes back to the card (or the pill opens it).
  useEffect(() => {
    if (view !== "card" && view !== "pill") return;
    const onKey = (event: KeyboardEvent) => {
      if (!isTourKey(event)) return;
      event.preventDefault();
      if (view === "pill") resumeRef.current();
      else focusSoon(() => document.querySelector<HTMLElement>("[data-tour-card] .lg-tour-title"));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [view]);

  // The company page the tour shows, asked for once, the first time a card needs one.
  useEffect(() => {
    if (view !== "card" || step?.route !== "company" || companyId !== undefined || empty) return;
    let live = true;
    loadTourCompany(workspaceId).then(
      (result) => live && setCompanyId(result.ok ? result.data.companyId : null),
      () => live && setCompanyId(null),
    );
    return () => {
      live = false;
    };
  }, [view, step?.route, companyId, empty, workspaceId]);

  // A card reached by a tour button goes to its page, unless typed-in input would be lost. A tour
  // asked for with ?tour= makes one move that also takes ?tour= off the address.
  useEffect(() => {
    if (view !== "card" || !run || !run.nav || !step || navDone.current === run.nav) return;
    if (step.route === "company" && companyId === undefined && !empty) return;
    navDone.current = run.nav;
    const href = step.route && !onRoute(step.route) && !noCompany ? hrefOf(step.route) : null;
    const go = href && !hasUnsavedInput() ? href : null;
    if (run.fromRequest) {
      const clean = go ?? withoutTourParam();
      if (clean) router.replace(clean, { scroll: false });
    } else if (go) router.push(go, { scroll: step.kind === "done" });
  }, [view, run, step, companyId, empty, noCompany, onRoute, hrefOf, router]);

  // The closing card lands on the top of its page, where the next things to try begin. The router
  // keeps an old scroll position when the page was visited earlier in the tour.
  const doneHere = view === "card" && step?.kind === "done" && !!step.route && onRoute(step.route);
  useEffect(() => {
    if (!doneHere) return;
    const raf = requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "auto" }));
    return () => cancelAnimationFrame(raf);
  }, [doneHere]);

  // Find the card's control, and keep finding it as the page changes (a route arriving, a claim
  // redrawing the row). Done on the next frame, outside rendering.
  useEffect(() => {
    if (view !== "card" || !step || step.kind !== "coach") return;
    const here = !step.route || onRoute(step.route);
    let raf = 0;
    const find = () => {
      raf = 0;
      if (here && step.open && opened.current !== stepKey) {
        const toggle = document.querySelector<HTMLButtonElement>(`${anchorSelector(step.open)} > button[aria-expanded="false"]`);
        if (toggle) {
          opened.current = stepKey;
          toggle.click();
        }
      }
      const el = here ? pickAnchor(step) : null;
      setFound((prev) => (prev && prev.key === stepKey && prev.el === el ? prev : { key: stepKey, el }));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(find);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "open", "aria-expanded"] });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [view, step, stepKey, onRoute]);

  const anchor = view === "card" && step?.kind === "coach" && found?.key === stepKey ? found.el : null;

  // A card whose control lives on a page waits, hidden, while that page and its control arrive, so
  // it appears once, in its place, instead of showing a stand-in drawing and then jumping. It waits
  // up to 6 seconds for the page, then 1.2 more for the control once the page is there. A control
  // that never shows (no company to open, AI off) is drawn after that. A page opened elsewhere in the
  // middle of the tour has nothing on its way (nav 0), so the card shows there at once.
  const arrived = !!step && (!step.route || onRoute(step.route));
  useEffect(() => {
    if (view !== "card" || !step || step.kind !== "coach" || !step.route) return;
    const timer = window.setTimeout(() => setWaited(stepKey), arrived ? 1200 : 6000);
    return () => window.clearTimeout(timer);
  }, [view, step, stepKey, arrived]);
  const waiting = view === "card" && step?.kind === "coach" && !!step.route && (arrived || !!run?.nav) && !anchor && !noCompany && waited !== stepKey;

  // The claim card reacts to a real claim made while it is open: it says the company is yours and
  // until when, and the page stays where it was while the queue redraws around the claimed row.
  useEffect(() => {
    if (view !== "card" || run?.tour !== "basics" || step?.key !== "claim") return;
    let saved = -1;
    let until = 0;
    let user = false;
    const onSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || !form.matches(".lg-qclaim")) return;
      const name = form.closest(".lg-qrow")?.querySelector(".lg-qopen")?.textContent?.trim() ?? "";
      holdScroll.current = stepKey;
      saved = window.scrollY;
      until = Date.now() + 2500;
      user = false;
      const day = dates.day(new Date(Date.now() + claimWindowDays * 86_400_000));
      setClaimed({ key: stepKey, name, until: day });
    };
    const keep = () => {
      if (saved < 0 || user || Date.now() > until) return;
      if (Math.abs(window.scrollY - saved) > 120) window.scrollTo({ top: saved, behavior: "auto" });
    };
    const mine = (event: Event) => {
      if (event.isTrusted) user = true;
    };
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("scroll", keep, { passive: true });
    window.addEventListener("wheel", mine, { passive: true });
    window.addEventListener("touchmove", mine, { passive: true });
    window.addEventListener("keydown", mine);
    return () => {
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("scroll", keep);
      window.removeEventListener("wheel", mine);
      window.removeEventListener("touchmove", mine);
      window.removeEventListener("keydown", mine);
    };
  }, [view, run?.tour, step?.key, stepKey, claimWindowDays, dates]);

  // The highlight: an attribute the stylesheet draws as the moss outline.
  useEffect(() => {
    if (!anchor) return;
    anchor.setAttribute("data-tour-focus", "");
    return () => anchor.removeAttribute("data-tour-focus");
  }, [anchor]);

  // A demo never outlives its card: moving on, hiding or closing stops it and puts the page back.
  useEffect(() => {
    return () => {
      demoRef.current?.abort();
      demoRef.current = null;
      setDemoing(false);
    };
  }, [stepKey, view]);

  // While a demo plays, any click or key press of the person's own stops it (the demo's own
  // clicks and keys are not trusted events, so they don't).
  useEffect(() => {
    if (!demoing) return;
    const stop = (event: Event) => {
      if (event.isTrusted) demoRef.current?.abort();
    };
    document.addEventListener("pointerdown", stop, true);
    document.addEventListener("keydown", stop, true);
    document.addEventListener("wheel", stop, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", stop, true);
      document.removeEventListener("keydown", stop, true);
      document.removeEventListener("wheel", stop, true);
    };
  }, [demoing]);

  // The ring around the control, and the lift that keeps the card (or the floating pill) clear of
  // the notes that appear at the bottom right ("Claimed Lumen Circuits."). Both follow the page every
  // frame while shown, so a section opening, a scroll or a note arriving moves them at once.
  useEffect(() => {
    if (view !== "card" && view !== "pill") return;
    let ring = ringRef.current;
    let ringShown = false;
    let raf = 0;
    let lastLift = -1;
    let pad = 8;
    let padTop = 8;
    let padBottom = 8;
    const follow = () => {
      raf = requestAnimationFrame(follow);
      // The ring.
      if (anchor && anchor.isConnected && view === "card") {
        if (!ring) {
          ring = document.createElement("div");
          ring.className = "lg-tour-ring";
          ring.setAttribute("aria-hidden", "true");
          document.body.appendChild(ring);
          ringRef.current = ring;
        }
        const r = anchor.getBoundingClientRect();
        // A control taller than the window (a long queue): a ring around it would show only as two
        // stray lines down the sides, so there is none.
        if (r.height > window.innerHeight - 24) {
          if (ringShown) {
            ring.removeAttribute("data-on");
            ringShown = false;
          }
        } else {
        // The same 10px of air around every control, so the ring never hugs its words. Above and
        // below, it never reaches into the line next to it, but keeps at least 5px.
        if (!ringShown) {
          const css = getComputedStyle(anchor);
          pad = 10;
          const room = (sibling: Element | null, above: boolean) => {
            if (!(sibling instanceof HTMLElement)) return pad;
            const b = sibling.getBoundingClientRect();
            if (b.height === 0) return pad;
            const gap = above ? r.top - b.bottom : b.top - r.bottom;
            return gap < 0 ? pad : Math.min(pad, Math.max(5, gap - 2));
          };
          // The first or last item of a list: the line next to it is the list's own neighbour.
          padTop = room(anchor.previousElementSibling ?? anchor.parentElement?.previousElementSibling ?? null, true);
          padBottom = room(anchor.nextElementSibling ?? anchor.parentElement?.nextElementSibling ?? null, false);
          // Corners that follow the control's own, a little rounder for the air around it.
          ring.style.setProperty("--lg-tour-ring-r", `${Math.round(Math.max(6, (Number.parseFloat(css.borderTopLeftRadius) || 0) + pad))}px`);
        }
        const PAD = pad;
        if (!ringShown) {
          // A new control: the ring arrives there, rather than sliding over from the last page.
          ring.dataset.jump = "";
          ring.removeAttribute("data-on");
        }
        // Kept inside the window, and below the header's double rule when the control sits under it.
        const headBottom = document.querySelector(".lg-head")?.getBoundingClientRect().bottom ?? 0;
        const floor = r.top >= headBottom - 1 && headBottom > 0 ? headBottom + 3 : 3;
        const left = Math.max(3, r.left - PAD);
        const right = Math.min(window.innerWidth - 3, r.right + PAD);
        const top = Math.max(floor, r.top - padTop);
        const bottom = Math.min(window.innerHeight - 3, r.bottom + padBottom);
        ring.style.setProperty("left", `${Math.round(left)}px`);
        ring.style.setProperty("top", `${Math.round(top)}px`);
        ring.style.setProperty("width", `${Math.round(Math.max(0, right - left))}px`);
        ring.style.setProperty("height", `${Math.round(Math.max(0, bottom - top))}px`);
        if (!ringShown) {
          void ring.offsetWidth;
          delete ring.dataset.jump;
          ring.dataset.on = "";
          ringShown = true;
        }
        }
      } else if (ring && ringShown) {
        ring.removeAttribute("data-on");
        ringShown = false;
      }
      // The lift over the notes.
      const target =
        view === "card" ? cardRef.current : document.querySelector<HTMLElement>(".lg-tour-pill:not(.lg-tour-slot .lg-tour-pill)");
      if (!target) return;
      let lift = 0;
      const box = target.getBoundingClientRect();
      // Where it sits unlifted: the lift actually applied right now, which is partway while the
      // lift glides (reading the target value instead made the lift chase itself and stop short).
      const shift = Number.parseFloat(getComputedStyle(target).translate.split(" ")[1] ?? "0") || 0;
      const top = box.top - shift;
      const bottom = box.bottom - shift;
      // The floating pill on a phone also keeps off the Ask box pinned at the foot of the page.
      if (view === "pill") {
        for (const form of document.querySelectorAll<HTMLElement>(".lg-askform")) {
          const n = form.getBoundingClientRect();
          const across = n.left < box.right && box.left < n.right;
          if (n.height > 0 && across && bottom > n.top - 8 && top < n.bottom) lift = Math.max(lift, bottom - (n.top - 8));
        }
      }
      for (const lane of document.querySelectorAll<HTMLElement>(".lg-notes-lane, .lg-notes")) {
        if (lane.childElementCount === 0) continue;
        for (const note of lane.children) {
          const n = note.getBoundingClientRect();
          if (n.width === 0 || n.height === 0) continue;
          const across = n.left < box.right && box.left < n.right;
          if (across && bottom > n.top - 12 && top < n.bottom) lift = Math.max(lift, bottom - (n.top - 12));
        }
      }
      // Never lifted off the top of the window.
      lift = Math.max(0, Math.min(lift, top - 8));
      if (Math.abs(lift - lastLift) > 0.5) {
        lastLift = lift;
        if (lift > 0) target.style.setProperty("--lg-tour-lift", `${Math.round(lift)}px`);
        else target.style.removeProperty("--lg-tour-lift");
      }
    };
    raf = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(raf);
      ring?.removeAttribute("data-on");
    };
  }, [view, anchor]);

  // The ring goes with the tour.
  useEffect(
    () => () => {
      ringRef.current?.remove();
      ringRef.current = null;
    },
    [],
  );

  // Bring the control into view once per card (and again if it is redrawn as a new element).
  // A control that grows just after (a section the card opened, loading its rows) is brought into
  // view again once, while the person hasn't scrolled away themselves.
  useEffect(() => {
    if (!anchor) return;
    const into = () =>
      holdScroll.current !== stepKey &&
      scrollIntoBand(bandTarget(anchor, step?.kind === "coach" ? spotOf(step, anchor) : null, cardRef.current), cardRef.current, !!step?.alignTop, anchor);
    const raf = requestAnimationFrame(into);
    let height = anchor.getBoundingClientRect().height;
    let settled = false;
    const grow = new ResizeObserver(() => {
      const now = anchor.getBoundingClientRect().height;
      if (!settled && now > height + 40) into();
      height = now;
    });
    grow.observe(anchor);
    const stop = (event: Event) => {
      if (event.isTrusted) settled = true;
    };
    const timer = window.setTimeout(() => (settled = true), 2500);
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      grow.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
    };
  }, [anchor, stepKey, step]);

  // Place the coach card (desktop), through the CSSOM (the style policy allows it). A small control
  // gets the card right beside it, with a notch pointing at it. A big one (the queue, a whole form,
  // the agents block) gets the card wherever it covers the least: the empty corner of the block, or
  // the side of the page with nothing on it (tour-logic.ts bestPlace). Nothing it is about is ever
  // under it if there is anywhere else to go; when there isn't, the card goes compact. On a phone
  // the card is the bottom sheet (tour.css).
  const freeAt = useRef<{ key: string; left: number; top: number } | null>(null);
  const compactKey = useRef("");
  const narrowKey = useRef("");
  const dockKey = useRef("");
  const dockAt = useRef<{ key: string; side: "right" | "left" } | null>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || view !== "card" || !step || step.kind === "welcome") return;
    if (compactKey.current !== stepKey) delete card.dataset.compact;
    if (dockKey.current !== stepKey) delete card.dataset.dock;
    if (narrowKey.current !== stepKey) {
      delete card.dataset.narrow;
      card.style.removeProperty("width");
    }
    // What the card must not sit on besides its control (the step's `keep`), as seen now.
    const keepBoxes = (): Box[] =>
      step.kind !== "coach" || !step.keep
        ? []
        : step.keep.flatMap((sel) =>
            [...document.querySelectorAll<HTMLElement>(anchorSelector(sel))]
              .filter((el) => !el.closest("[data-tour-card]"))
              .map((el) => el.getBoundingClientRect())
              .filter((b) => b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < window.innerHeight),
          );
    const place = (full: boolean) => {
      const r = anchor && step.kind === "coach" ? anchor.getBoundingClientRect() : null;
      const size = { width: card.offsetWidth, height: card.offsetHeight };
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const phone = matches(PHONE);
      const near = placeCard({ anchor: r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null, card: size, viewport, phone });
      const root = document.documentElement;
      if (near.place === "sheet") {
        card.dataset.place = "sheet";
        card.style.removeProperty("left");
        card.style.removeProperty("top");
        delete card.dataset.arrow;
        // The bottom sheet covers the end of the page: the page gets that much room after its end
        // (tour.css), so a control near the bottom of a short page can still scroll above the sheet.
        // A control low on the screen that the page can't scroll clear of the sheet (pinned there,
        // like the Ask box, or the page already at its end): the sheet goes to the top instead.
        // Decided once per card, once the page has settled, so the sheet doesn't jump back and forth.
        if (full && r && anchor && dockKey.current !== stepKey) {
          const sheetTop = card.getBoundingClientRect().top;
          const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
          const low = r.bottom > sheetTop + 4 && r.top > window.innerHeight * 0.4 && r.height < sheetTop;
          if (low && (pinned(anchor) || atEnd)) {
            dockKey.current = stepKey;
            card.dataset.dock = "top";
          }
        }
        if (card.dataset.dock === "top") {
          delete root.dataset.tourSheet;
          root.style.removeProperty("--lg-tour-sheet");
          return;
        }
        root.dataset.tourSheet = "";
        root.style.setProperty("--lg-tour-sheet", `${Math.ceil(window.innerHeight - card.getBoundingClientRect().top)}px`);
        return;
      }
      delete root.dataset.tourSheet;
      root.style.removeProperty("--lg-tour-sheet");
      // Desktop: the card waits in the bottom right corner, so Next is in the same place card after
      // card. It moves only when it would sit on what it is about: to the bottom left corner, then
      // beside a small control, then wherever it covers least. Decided when the page settles, and
      // kept while scrolling.
      // A card that names the box it sits under (Connect your agents: the example chat in the
      // section's right column): the column under it is free, so the card takes that column's
      // width and sits there, off the setup steps on the left and the section's lead above.
      if (step.kind === "coach" && step.dockBelow && anchor) {
        const ref = [...document.querySelectorAll<HTMLElement>(anchorSelector(step.dockBelow))].find((el) => !el.closest("[data-tour-card]"));
        const b = ref?.getBoundingClientRect();
        if (b && b.width > 0 && b.bottom > 0) {
          const width = Math.round(Math.min(Math.max(b.width, 280), viewport.width - 16 - b.left));
          if (narrowKey.current !== stepKey || card.style.getPropertyValue("width") !== `${width}px`) {
            narrowKey.current = stepKey;
            card.dataset.narrow = "";
            card.style.setProperty("width", `${width}px`);
          }
          const height = card.offsetHeight;
          const head = document.querySelector<HTMLElement>(".lg-head");
          const headBottom = head ? Math.max(0, head.getBoundingClientRect().bottom) : 0;
          // Just under the box; a few pixels tighter when that is what it takes to fit the window.
          const top = Math.max(Math.min(b.bottom + 14, viewport.height - 12 - height), b.bottom - 2, headBottom + 12);
          if (top + height <= viewport.height - 12) {
            dockAt.current = null;
            freeAt.current = { key: stepKey, left: b.left, top };
            card.dataset.place = "free";
            delete card.dataset.dock;
            delete card.dataset.arrow;
            card.style.setProperty("left", `${Math.round(b.left)}px`);
            card.style.setProperty("top", `${Math.round(top)}px`);
            return;
          }
        }
      }
      const docked = dockAt.current?.key === stepKey ? dockAt.current : null;
      if (!full && docked) return;
      if (full) {
      const spineRight = document.querySelector(".lg-spine")?.getBoundingClientRect().right ?? 0;
      const hard: Box[] = keepBoxes();
      if (anchor && step.kind === "coach" && r) {
        const shown = Math.min(r.bottom, viewport.height) - Math.max(r.top, 0);
        if (shown < viewport.height / 2) hard.push({ top: r.top - 12, left: r.left - 12, width: r.width + 24, height: r.height + 24 });
        else {
          for (const el of spotsOf(step, anchor)) hard.push(el.getBoundingClientRect());
          // A step that names what matters on its big control keeps off that; otherwise off all of it.
          if (!step.keep) for (const box of inkBoxes(anchor, 900)) hard.push(box);
        }
      }
      const covers = (left: number, top: number) =>
        hard.some((b) => Math.min(left + size.width, b.left + b.width) - Math.max(left, b.left) > 2 && Math.min(top + size.height, b.top + b.height) - Math.max(top, b.top) > 2);
      const dockTop = viewport.height - 24 - size.height;
      let side: "right" | "left" | null = !covers(viewport.width - 24 - size.width, dockTop) ? "right" : !covers(spineRight + 24, dockTop) ? "left" : null;
      // Neither corner is clear, but the page leaves a gutter on the right (Ask Coppice's answer, a
      // narrow form): the card narrows to fit it rather than sitting on the result. It only ever
      // narrows on one card, so it never grows and shrinks back and forth.
      if (!side && !phone && hard.length > 0) {
        const right = Math.max(...hard.filter((b) => b.top < viewport.height && b.top + b.height > 0).map((b) => b.left + b.width));
        const gutter = Math.floor(viewport.width - 24 - right - 12);
        if (gutter >= 248 && gutter < size.width) {
          narrowKey.current = stepKey;
          card.dataset.narrow = "";
          card.style.setProperty("width", `${gutter}px`);
          side = "right";
        }
      }
      if (side) {
        dockAt.current = { key: stepKey, side };
        freeAt.current = null;
        card.dataset.place = "dock";
        if (side === "left") card.dataset.dock = "left";
        else delete card.dataset.dock;
        delete card.dataset.arrow;
        card.style.removeProperty("left");
        card.style.removeProperty("top");
        return;
      }
      dockAt.current = null;
      if (card.dataset.dock === "left") delete card.dataset.dock;
      }
      // Beside the control, unless that sits on something the card must keep off.
      const besideClear =
        near.place === "beside" &&
        !keepBoxes().some((b) => Math.min(near.left + size.width, b.left + b.width) - Math.max(near.left, b.left) > 2 && Math.min(near.top + size.height, b.top + b.height) - Math.max(near.top, b.top) > 2);
      if (near.place === "beside" && besideClear && r) {
        card.dataset.place = "beside";
        freeAt.current = null;
        card.style.setProperty("left", `${Math.round(near.left)}px`);
        card.style.setProperty("top", `${Math.round(near.top)}px`);
        // The small notch on the card's edge that points at the control.
        card.dataset.arrow = near.top >= r.top + r.height ? "up" : "down";
        const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 48) - near.left, 22), card.offsetWidth - 22);
        card.style.setProperty("--lg-tour-arrow-x", `${Math.round(x)}px`);
        return;
      }
      // Free placement is measured from the page's text, so it is worked out again only when
      // asked to (a new card, a resize, the page settling after a scroll), not on every frame.
      const kept = freeAt.current?.key === stepKey ? freeAt.current : null;
      if (!full && kept) return;
      const spine = document.querySelector(".lg-spine")?.getBoundingClientRect().right ?? 0;
      const head = document.querySelector<HTMLElement>(".lg-head");
      // Below the header (and the demo banner above it) whenever it is on screen, sticky or not:
      // the card never sits on the workspace name, the search box or the banner.
      const headBottom = head ? Math.max(0, head.getBoundingClientRect().bottom) : 0;
      const bounds = { left: spine + 16, top: headBottom + 12, right: viewport.width - 16, bottom: viewport.height - 16 };
      const obstacles: Obstacle[] = [];
      if (anchor && step.kind === "coach" && r) {
        // A control shorter than half the window: off its ring entirely, empty parts included, since
        // the page has room around it. A taller one fills the page, so only what is on it counts.
        const shown = Math.min(r.bottom, viewport.height) - Math.max(r.top, 0);
        if (shown < viewport.height / 2) obstacles.push({ box: { top: r.top - 10, left: r.left - 10, width: r.width + 20, height: r.height + 20 }, weight: 0.5 });
        for (const el of spotsOf(step, anchor)) obstacles.push({ box: el.getBoundingClientRect(), weight: 6 });
        for (const box of keepBoxes()) obstacles.push({ box, weight: 4 });
        for (const box of inkBoxes(anchor, 900)) obstacles.push({ box, weight: 1 });
      }
      const main = document.getElementById("main");
      if (main) for (const box of inkBoxes(main, 900)) obstacles.push({ box, weight: 0.2 });
      // The header's search box and buttons stay usable.
      if (head) for (const box of inkBoxes(head, 60)) obstacles.push({ box, weight: 1 });
      const at = bestPlace({
        bounds,
        card: size,
        obstacles,
        near: r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null,
        current: kept,
      });
      freeAt.current = { key: stepKey, left: at.left, top: at.top };
      card.dataset.place = "free";
      delete card.dataset.arrow;
      card.style.setProperty("left", `${Math.round(at.left)}px`);
      card.style.setProperty("top", `${Math.round(at.top)}px`);
      // Nowhere clear enough: the tip waits until Show me, so the card is smaller. Once per card,
      // so the card doesn't grow and shrink as it moves.
      if (at.covered > 1500 && anchor && compactKey.current !== stepKey) {
        compactKey.current = stepKey;
        card.dataset.compact = "";
      }
    };
    place(true);
    let raf = 0;
    let settle = 0;
    const replace = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          place(false);
        });
    };
    const again = () => {
      replace();
      window.clearTimeout(settle);
      settle = window.setTimeout(() => place(true), 180);
    };
    window.addEventListener("scroll", again, { passive: true, capture: true });
    window.addEventListener("resize", again);
    // Show me put a result on the page (tour-demo.ts): placed again at once, off the result.
    const now = () => place(true);
    window.addEventListener("lg-tour-replace", now);
    const resize = new ResizeObserver(again);
    resize.observe(card);
    // The control can grow after the card is placed (Fresh leads loading its rows).
    if (anchor) resize.observe(anchor);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      window.removeEventListener("scroll", again, { capture: true });
      window.removeEventListener("resize", again);
      window.removeEventListener("lg-tour-replace", now);
      resize.disconnect();
      delete document.documentElement.dataset.tourSheet;
      document.documentElement.style.removeProperty("--lg-tour-sheet");
    };
  }, [view, step, anchor, stepKey]);

  // Each card takes focus on its title, without scrolling, unless the person is typing somewhere.
  // A card that waited for its page takes it again once it shows, if the move to the page left
  // focus nowhere (on the page itself), so a tour started from the account menu is announced.
  useEffect(() => {
    if (view !== "card" || !stepKey) return;
    const active = document.activeElement as HTMLElement | null;
    if (isEditable(active) && !active?.closest("[data-tour-card]")) return;
    // Shown after waiting: only if focus has nowhere better to be (the move to the page left it on
    // the page itself), never taken from something the person chose meanwhile.
    if (focusedKey.current === stepKey && active && active !== document.body && !active.closest("[data-tour-card]")) return;
    focusedKey.current = stepKey;
    const raf = requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [view, stepKey, waiting]);

  // The welcome card is a real modal, opened with showModal. Escape (the dialog's cancel) does what
  // "Skip for now" does; a close that comes some other way (a browser closing it by itself) is
  // treated the same, so the welcome never lingers closed but mounted.
  const welcome = view === "card" && step?.kind === "welcome";
  const skipRef = useRef<() => void>(() => {});
  useEffect(() => {
    const dialog = welcomeRef.current;
    if (!welcome || !dialog) return;
    if (!dialog.open) dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    const closed = () => {
      if (dialog.isConnected) skipRef.current();
    };
    dialog.addEventListener("close", closed);
    return () => dialog.removeEventListener("close", closed);
  }, [welcome]);

  // Next's reward, once the new card is drawn (the motion kit skips it under reduced motion).
  useEffect(() => {
    if (!stepKey) return;
    const card = cardRef.current;
    if (stampPip.current !== null) {
      void completeStamp(card?.querySelector(`[data-pip="${stampPip.current}"]`));
      stampPip.current = null;
    }
    if (finished.current && step?.kind === "done") {
      finished.current = false;
      void celebrate(sealRef.current, { mark: sealRef.current?.querySelector("svg") });
    }
  }, [stepKey, step]);

  // The Alt+T listener calls the latest resume, and the welcome's close listener the latest hide
  // (both read the current card and progress).
  useLayoutEffect(() => {
    resumeRef.current = resume;
    skipRef.current = hide;
    nextRef.current = next;
  });

  // The samples are in: once the page has redrawn with them (the workspace is no longer empty),
  // the tour goes on to the queue, now with real rows. If the redraw is slow it goes on anyway.
  useEffect(() => {
    if (samples.state !== "waiting") return;
    const go = () => {
      setSamples({ state: "idle" });
      nextRef.current();
    };
    if (!empty) {
      go();
      return;
    }
    const timer = window.setTimeout(go, 8000);
    return () => window.clearTimeout(timer);
  }, [samples.state, empty]);

  const pillSlot = usePillSlot();

  if (!run || !step || view === "closed" || view === "waiting") return null;

  if (view === "pill") {
    const label = run.offer
      ? `AI tour · ${progress.aiStep > 0 ? "Resume" : "Start"}`
      : step.kind === "welcome" ? "Basics · Start" : step.kind === "done" ? `${run.tour === "ai" ? "AI tour" : "Basics"} · Finish` : `${run.tour === "ai" ? "AI tour" : "Basics"} ${coachNumber} of ${coachTotal} · Resume`;
    // The phone's top bar has room for a few words beside the workspace name: a shorter label
    // there, with the full one for screen readers.
    const inBar = pillSlot?.id === "lg-tour-slot-bar";
    const short = run.offer ? "AI tour" : step.kind === "welcome" ? "Start tour" : step.kind === "done" ? "Finish tour" : `Tour ${coachNumber}/${coachTotal}`;
    // Skipped at the welcome ("Look around on my own"): not a call to action that looks stuck, just
    // a quiet "Tour" in the header for whoever wants it later.
    const quiet = !run.offer && step.kind === "welcome";
    const pill = quiet ? (
      <button type="button" className="lg-tour-pill" data-quiet="" onClick={resume} aria-keyshortcuts="Alt+T" aria-label="Take the 2-minute tour">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="lg-tour-pill-icon">
          <path d="M3 1.8v8.4L10 6 3 1.8Z" fill="currentColor" />
        </svg>
        Tour
      </button>
    ) : (
      <button type="button" className="lg-tour-pill" onClick={resume} aria-keyshortcuts="Alt+T" aria-label={inBar ? label : undefined}>
        {inBar ? short : label}
      </button>
    );
    // The pill sits in the header (beside the board year on a wide screen, at the end of the top
    // bar on a phone), so it never covers the page. Without the header it floats (tour.css).
    return pillSlot ? createPortal(pill, pillSlot) : pill;
  }

  if (step.kind === "welcome") {
    return (
      <dialog
        ref={welcomeRef}
        className="lg-tour-welcome"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-tour-card=""
        onCancel={(event) => {
          // Escape skips for now, like the button; the pill keeps the tour one click away.
          event.preventDefault();
          hide();
        }}
        onKeyDown={(event) => {
          // Tab moves between the buttons and stays in the dialog rather than leaving for the browser's toolbar.
          if (event.key === "Tab") {
            event.preventDefault();
            const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
            const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const to = at < 0 ? 0 : (at + (event.shiftKey ? buttons.length - 1 : 1)) % buttons.length;
            buttons[to]?.focus();
          }
        }}
      >
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="lg-tour-title">
          {demoLifetime ? "You're in a demo workspace." : `Welcome to ${workspaceName}.`}
        </h2>
        <p id={bodyId} className="lg-tour-body">
          {demoLifetime
            ? `${workspaceName} is a made-up club and you're signed in as its owner, Taylor. Click anything. This copy is deleted after ${demoLifetime}.`
            : empty
              ? `${step.body} Your workspace has no companies yet, so the tour can load ${SAMPLE_COUNT} made-up sample companies and show you on real rows. They're marked as samples and come off again in one step.`
              : step.body}
        </p>
        {empty && !demoLifetime ? (
          <>
            <div className="lg-tour-actions lg-tour-welcome-samples">
              <button
                type="button"
                className="lg-btn lg-btn-primary"
                onClick={() => void loadSamples()}
                aria-busy={samples.state === "loading" || samples.state === "waiting" || undefined}
                data-tour-samples=""
              >
                {samples.state === "loading" || samples.state === "waiting" ? "Loading the samples..." : `Load ${SAMPLE_COUNT} samples and start`}
              </button>
              <button type="button" className="lg-btn" onClick={next} disabled={samples.state === "loading" || samples.state === "waiting"}>
                Tour without samples
              </button>
              <button type="button" className="lg-btn lg-tour-quiet" onClick={hide}>
                Skip for now
              </button>
            </div>
            {samples.state === "error" && (
              <p className="lg-error mt-2" role="alert">
                {samples.error}
              </p>
            )}
          </>
        ) : (
          <div className="lg-tour-actions">
            <button type="button" className="lg-btn lg-btn-primary" onClick={next}>
              Take the 2-minute tour
            </button>
            <button type="button" className="lg-btn lg-tour-quiet" onClick={hide}>
              {demoLifetime ? "Look around on my own" : "Skip for now"}
            </button>
          </div>
        )}
      </dialog>
    );
  }

  const here = !step.route || onRoute(step.route);
  const goHref = step.route && !here ? hrefOf(step.route) : null;
  const tourName = run.tour === "ai" ? "AI tour" : "Basics";
  const lastCoachAlone = step.kind === "coach" && index === steps.length - 1;
  // The last coach card before the done card finishes the tour, so its button says so.
  const lastCoach = step.kind === "coach" && steps[index + 1]?.kind === "done";
  const phone = matches(PHONE);
  const body =
    claimed?.key === stepKey
      ? `Nice. ${claimed.name ? `${claimed.name} is` : "It's"} yours until ${claimed.until}. Email them, then log it on its page.`
      : // "Either" only while the account menu offers both (it leaves the AI tour out while AI is off).
    step.kind === "done" && run.tour === "basics" && progress.aiDone && aiConfigured && aiOn
      ? "Replay either tour from the account menu."
      : step.anchorBody && anchor?.matches(anchorSelector(step.anchorBody.anchor))
        ? step.anchorBody.body
        : phone && step.phoneBody
          ? step.phoneBody
          : step.body;
  // Draw the control when it can't be shown: not on this page, or no company page to go to.
  // A card waiting for its page after a move shows nothing in its place yet (no drawing flashing in
  // and out): the page and its control are about to arrive.
  const justClaimed = step.kind === "coach" && claimed?.key === stepKey ? claimed : null;
  const previewing = step.kind === "coach" && !!step.preview && preview?.key === stepKey ? preview : null;
  const drawing =
    !justClaimed &&
    !previewing &&
    step.kind === "coach" &&
    !!step.illustration &&
    !waiting &&
    (!anchor || (!!step.drawUnless && !anchor.matches(anchorSelector(step.drawUnless))));
  // A tip that only explains what the demo leaves out is no turn of theirs to take.
  const tip = phone && step.phoneTip ? step.phoneTip : step.tip;
  const tipLead = step.tipIsNote ? null : shown === stepKey ? "Your turn. " : "Tip: ";
  // "Show me": the ring pulses, the control comes into view, and the card's demo plays on the real
  // page (tour-demo.ts), then puts everything back. Pressed while playing, it stops.
  const showMe = () => {
    if (demoRef.current) {
      demoRef.current.abort();
      demoRef.current = null;
      setDemoing(false);
      return;
    }
    if (!anchor) return;
    const ring = ringRef.current;
    if (ring) {
      ring.removeAttribute("data-pulse");
      void ring.offsetWidth;
      ring.dataset.pulse = "";
    }
    scrollIntoBand(bandTarget(anchor, step.kind === "coach" ? spotOf(step, anchor) : null, cardRef.current), cardRef.current, !!step.alignTop, anchor);
    const controller = new AbortController();
    demoRef.current = controller;
    setDemoing(true);
    // A preview card plays what pressing its button gives you, in the card itself.
    if (step.kind === "coach" && step.demo === "preview" && step.preview) setPreview((p) => ({ key: stepKey, run: (p?.run ?? 0) + 1 }));
    const key = stepKey;
    const from = cardRef.current?.querySelector<HTMLElement>("[data-show-me]") ?? null;
    const reduced = prefersReducedMotion();
    void (async () => {
      let target: HTMLElement | null = null;
      try {
        // Let a scroll into view settle before the pointer sets off.
        await new Promise((resolve) => window.setTimeout(resolve, reduced ? 0 : 380));
        if (!controller.signal.aborted) target = await runDemo({ step, anchor, from, signal: controller.signal, reduced, live: !!demoLifetime });
      } finally {
        if (demoRef.current === controller) {
          demoRef.current = null;
          setDemoing(false);
        }
      }
      if (!target || controller.signal.aborted) return;
      setShown(key);
      // Your turn: focus goes to the control the card is about.
      const focusable = target.matches(FOCUSABLE) ? target : target.querySelector<HTMLElement>(FOCUSABLE);
      if (focusable) focusable.focus({ preventScroll: true });
    })();
  };

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      aria-keyshortcuts="Alt+T"
      className="lg-tour-card"
      data-kind={step.kind}
      data-wait={(waiting && !demoing) || undefined}
      data-demo={demoing || undefined}
      data-tour-card=""
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          escape();
          return;
        }
        // Tab past the card's last button goes to the control the card is about (the card sits at
        // the end of the page, where Tab would otherwise fall off it), or back to the card's start.
        if (event.key === "Tab" && !event.shiftKey) {
          const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
          if (items.length && document.activeElement === items.at(-1)) {
            const target = anchor ? (anchor.matches(FOCUSABLE) ? anchor : anchor.querySelector<HTMLElement>(FOCUSABLE)) : null;
            event.preventDefault();
            (target ?? items[0]).focus();
          }
        }
      }}
    >
      {step.kind === "coach" && (
        <>
          {/* One pip per card along the top, filled as each is finished; the count says the same. */}
          <span className="lg-tour-pips" aria-hidden="true">
            {steps.map((s, i) =>
              s.kind === "coach" ? <span key={s.key} data-pip={i} data-state={i < index ? "done" : i === index ? "now" : undefined} /> : null,
            )}
          </span>
          <p className="lg-tour-count">
            {/* A tour of one card has nothing to count. */}
            {coachTotal > 1 ? (
              <>
                <span className="lg-tour-count-name">{tourName} · </span>
                {coachNumber} of {coachTotal}
              </>
            ) : (
              tourName
            )}
          </p>
        </>
      )}
      {step.kind === "done" ? (
        <div className="lg-tour-donehead">
          <span className="lg-tour-seal" ref={sealRef} aria-hidden="true">
            <Tick size={20} auto={false} className="lg-tick-draw" />
          </span>
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="lg-tour-title">
            {step.title}
          </h2>
        </div>
      ) : (
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="lg-tour-title">
          {step.title}
        </h2>
      )}
      {!(step.kind === "done" && step.principles) && (
        <p id={bodyId} className="lg-tour-body" data-claimed={justClaimed ? "" : undefined}>
          {justClaimed && <Tick size={14} className="lg-tour-claimed-tick" />}
          {body}
        </p>
      )}
      {step.kind === "done" && step.principles && (
        // The basics end on the idea the features come from, as three numbered lines at reading
        // size: the content of the card. What to do next follows in a smaller line.
        <div className="lg-tour-principles" id={bodyId}>
          <p className="lg-tour-principles-title">{step.principles.title}</p>
          <ol>
            {step.principles.lines.map((line, i) => (
              <li key={line}>
                <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                {line}
              </li>
            ))}
          </ol>
          <p className="lg-tour-next">{body}</p>
        </div>
      )}
      {step.kind === "done" && step.tryNext && step.tryNext.length > 0 && (
        // Concrete things to try next, each one click from here.
        <div className="lg-tour-try">
          <p className="lg-tour-try-h">Try one now</p>
          <ul>
            {step.tryNext.map((item) => (
              <li key={item.to}>
                <button type="button" className="lg-tour-trybtn" onClick={() => void tryGo(item.to)}>
                  <span>{item.label}</span>
                  <ChevronRightIcon size={16} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {drawing && <Drawing kind={step.illustration!} days={claimWindowDays} />}
      {previewing && <Drawing key={previewing.run} kind={step.preview!} play="once" />}
      {step.kind === "coach" && noCompany && <p className="lg-tour-note">You&apos;ll see this on a company page you hold or can claim.</p>}
      {step.kind === "coach" && (goHref || anchor || step.link || demoing) && (
        <p className="lg-tour-go">
          {/* While Show me plays it stays Stop, even on the page a demo visits (Add a company). */}
          {goHref && !demoing ? (
            <button type="button" className="lg-btn lg-btn-sm" onClick={() => router.push(goHref)}>
              {ROUTE_LABELS[step.route as TourRoute]}
            </button>
          ) : (anchor || demoing) && !justClaimed && (step.demo || step.say) ? (
            <button type="button" className="lg-btn lg-btn-sm lg-tour-showme" onClick={showMe} data-show-me="" aria-pressed={demoing}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="lg-tour-showme-icon">
                {demoing ? <rect x="2.5" y="2.5" width="7" height="7" rx="1" fill="currentColor" /> : <path d="M3 1.8v8.4L10 6 3 1.8Z" fill="currentColor" />}
              </svg>
              {demoing ? "Stop" : shown === stepKey && !phone ? "Show me again" : "Show me"}
            </button>
          ) : null}
          {step.link && hrefOf(step.link.route) && (
            <button type="button" className="lg-linkbtn" onClick={() => router.push(hrefOf(step.link!.route)!)}>
              {step.link.label}
            </button>
          )}
        </p>
      )}
      {step.kind === "coach" && step.tip && anchor && !justClaimed && (
        // The faint line of what to try: it lights up once Show me has played ("your turn"). On a
        // phone it is one line that opens on a tap, so the sheet stays small.
        phone ? (
          <button
            type="button"
            className="lg-tour-tip lg-tour-tipbtn"
            data-fresh={shown === stepKey || undefined}
            aria-expanded={tipOpen === stepKey}
            onClick={() => setTipOpen((open) => (open === stepKey ? "" : stepKey))}
          >
            {tipLead && <span className="lg-tour-tip-lead">{tipLead}</span>}
            {tip}
          </button>
        ) : (
          <p className="lg-tour-tip" data-fresh={shown === stepKey || undefined}>
            {tipLead && <span className="lg-tour-tip-lead">{tipLead}</span>}
            {tip}
          </p>
        )
      )}
      <div className="lg-tour-actions">
        {step.kind === "coach" ? (
          <>
            {/* Next leads the row on every card, so it is always in the same place and never indented
                behind an empty space on the first card; Back follows it. */}
            <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" onClick={next}>
              {lastCoachAlone ? "Done" : lastCoach ? "Finish" : "Next"}
            </button>
            {index > firstCoach && (
              <button type="button" className="lg-btn lg-btn-sm" onClick={back}>
                Back
              </button>
            )}
            {/* Hide on every card, both tours: the card folds into the pill (Alt+T brings it back). */}
            <button type="button" className="lg-btn lg-btn-sm lg-tour-quiet" onClick={hide} aria-keyshortcuts="Escape">
              Hide
            </button>
          </>
        ) : run.tour === "basics" ? (
          // The basics' way on. An owner with nothing in yet: bring the list in. Otherwise the AI
          // tour while AI works here (with AI unavailable or off it is offered once an owner switches
          // it on, and stays in the account menu, so nothing is recorded as declined). The "Try one
          // now" links above are the other ways on.
          <>
            {role === "owner" && empty ? (
              <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" onClick={() => goOn(`${base}/import`)}>
                Import your sponsor list
              </button>
            ) : !progress.aiDone && aiConfigured && aiOn ? (
              <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" onClick={startAi}>
                Start the AI tour
              </button>
            ) : (
              <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" onClick={close}>
                Done
              </button>
            )}
            {(role === "owner" && empty) || (!progress.aiDone && aiConfigured && aiOn) ? (
              <button type="button" className="lg-btn lg-btn-sm lg-tour-quiet" onClick={escape}>
                Close
              </button>
            ) : null}
          </>
        ) : (
          <button type="button" className="lg-btn lg-btn-sm lg-btn-primary" onClick={close}>
            Close
          </button>
        )}
      </div>
    </div>
  );
}

// The header's slot for the Resume pill (shell.tsx): beside the board year on a wide screen, and
// at the right end of the phone's top bar, where it never sits on the page's own lines. Null
// before the header is there; the pill then floats.
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
function usePillSlot(): HTMLElement | null {
  return useSyncExternalStore(
    subscribePhone,
    () => document.getElementById(matches(PHONE) ? "lg-tour-slot-bar" : "lg-tour-slot"),
    () => null,
  );
}
