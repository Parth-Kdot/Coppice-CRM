"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { AgentView } from "@/components/agent/agent-view";
import type { AgentCatalog } from "@/lib/agent/catalog";
import { REDUCED_MOTION, setupGsap } from "./motion";
import "./agent-mode.css";

// "Enable agent mode" under the hero's main button. It is a plain link to /agent, so it works with
// scripts off, reduced motion or a modifier click. With motion, a click plays a blackout instead:
// darkness spreads from the button cell by cell, with fragments of endpoints flickering at its edge.
// While it plays, /agent.json loads (it started loading when the pointer reached the button), and
// the moment the screen is black the same agent view the /agent page shows appears in place, with
// the address changed to /agent. No page load sits between the animation and the result. The
// animation draws on a canvas created outside React, so it starts on the click itself and the strict
// CSP is untouched.

const CELL = 16;
const DURATION = 1.05;
const GLYPHS = "{}[]/:._01<>=#$".split("");
const FRAGMENTS = ["GET", "POST", "/api/mcp", "tools/list", "oauth", "200", "json", "scope"];

type Cell = { x: number; y: number; at: number; glyph: string };

// A cheap, repeatable 0 to 1 value per cell, so the edge is ragged instead of a perfect circle.
function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function planCells(width: number, height: number, originX: number, originY: number): Cell[] {
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  // The first seed is the button. Three more break out a little later, so the spread feels alive.
  const seeds = [
    { x: originX, y: originY, delay: 0 },
    { x: width * 0.85, y: height * 0.2, delay: 0.25 },
    { x: width * 0.15, y: height * 0.9, delay: 0.32 },
    { x: width * 0.6, y: height * 0.95, delay: 0.38 },
  ];
  const far = Math.hypot(width, height);
  const cells: Cell[] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = c * CELL;
      const y = r * CELL;
      let at = Infinity;
      for (const s of seeds) at = Math.min(at, s.delay + (Math.hypot(x - s.x, y - s.y) / far) * 1.1);
      at += hash(c, r) * 0.28 + hash(r * 3, c * 7) * 0.12;
      cells.push({ x, y, at, glyph: GLYPHS[Math.floor(hash(c * 13, r * 5) * GLYPHS.length)] });
    }
  }
  const last = Math.max(...cells.map((cell) => cell.at));
  for (const cell of cells) cell.at = (cell.at / last) * (DURATION - 0.08);
  return cells.sort((a, b) => a.at - b.at);
}

// One request for the catalog per page view, shared by hover, focus and click.
let catalogRequest: Promise<AgentCatalog | null> | null = null;
function loadCatalog(): Promise<AgentCatalog | null> {
  catalogRequest ??= fetch("/agent.json")
    .then((response) => (response.ok ? (response.json() as Promise<AgentCatalog>) : null))
    .catch(() => null);
  return catalogRequest;
}

export function AgentModeButton() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<AgentCatalog | null>(null);
  const running = useRef(false);
  const cleanup = useRef<(() => void) | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const title = useRef("");

  // Focus moves into agent mode when it appears, so the keyboard and screen readers follow.
  useEffect(() => {
    if (catalog) overlay.current?.focus();
  }, [catalog]);

  // Back from /agent (shown in place) closes it again.
  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname !== "/agent") close(false);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      cleanup.current?.();
    };
  }, []);

  function close(goBack: boolean) {
    cleanup.current?.();
    cleanup.current = null;
    running.current = false;
    setCatalog(null);
    if (title.current) document.title = title.current;
    if (goBack && window.location.pathname === "/agent") window.history.back();
  }

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (window.matchMedia(REDUCED_MOTION).matches) return;
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    const rect = event.currentTarget.getBoundingClientRect();
    play(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  function play(originX: number, originY: number) {
    const catalogReady = loadCatalog();
    const { gsap } = setupGsap();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const canvas = document.createElement("canvas");
    canvas.className = "ld-blackout";
    canvas.setAttribute("aria-hidden", "true");
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const page = document.querySelector<HTMLElement>(".ld");
    const removeCanvas = () => {
      canvas.remove();
      if (page) gsap.set(page, { clearProps: "filter" });
    };
    cleanup.current = removeCanvas;
    if (!ctx) {
      router.push("/agent");
      return;
    }
    ctx.scale(ratio, ratio);
    ctx.font = `${CELL - 4}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = "top";

    const cells = planCells(width, height, originX, originY);
    let drawn = 0;
    const clock = { t: 0 };
    const paint = () => {
      const now = clock.t;
      // Cells that have just turned show a green glyph; older ones go solid black.
      while (drawn < cells.length && cells[drawn].at <= now) drawn++;
      for (let i = 0; i < drawn; i++) {
        const cell = cells[i];
        const age = now - cell.at;
        // Repainted for half a second, so a slow frame never leaves a glyph lit.
        if (age > 0.5) continue;
        ctx.fillStyle = "#050505";
        ctx.fillRect(cell.x, cell.y, CELL, CELL);
        if (age < 0.12) {
          ctx.fillStyle = age < 0.05 ? "#b6ff9c" : "#3c8a3a";
          ctx.fillText(cell.glyph, cell.x + 3, cell.y + 2);
        }
      }
      // A few endpoint words surface in the dark.
      if (Math.random() < 0.4 && drawn > 0) {
        const cell = cells[Math.floor(Math.random() * drawn)];
        ctx.fillStyle = "#2f6b2d";
        ctx.fillText(FRAGMENTS[Math.floor(Math.random() * FRAGMENTS.length)], cell.x, cell.y);
      }
    };

    const tl = gsap.timeline({
      onComplete: async () => {
        ctx.fillStyle = "#050505";
        ctx.fillRect(0, 0, width, height);
        const loaded = await catalogReady;
        if (!loaded) {
          // The catalog didn't load: fall back to the page itself.
          router.push("/agent");
          return;
        }
        setCatalog(loaded);
        window.history.pushState(null, "", "/agent");
        title.current = document.title;
        document.title = "Agent mode | Coppice";
      },
    });
    if (page) tl.to(page, { filter: "saturate(0.2) contrast(1.3)", duration: 0.35, ease: "power2.in" }, 0);
    // Linear time: the first cells turn on the very frame after the click.
    tl.to(clock, { t: DURATION, duration: DURATION, ease: "none", onUpdate: paint }, 0);
    paint();
  }

  const warm = () => void loadCatalog();

  return (
    <>
      <Link
        href="/agent"
        prefetch={false}
        className="ld-agent-btn"
        onClick={onClick}
        onPointerEnter={warm}
        onFocus={warm}
        onTouchStart={warm}
        aria-describedby="agent-mode-hint"
      >
        <span className="ld-agent-prompt" aria-hidden="true">
          &gt;_
        </span>
        Enable agent mode
      </Link>
      <span id="agent-mode-hint" className="sr-only">
        Shows only what an AI agent needs: the endpoints and what each one does.
      </span>
      {catalog &&
        createPortal(
          <div
            ref={overlay}
            tabIndex={-1}
            className="ag-overlay"
            data-lenis-prevent=""
            role="dialog"
            aria-modal="true"
            aria-label="Agent mode"
            onKeyDown={(event) => {
              if (event.key === "Escape") close(true);
            }}
          >
            <AgentView catalog={catalog} onExit={() => close(true)} parse />
          </div>,
          document.body,
        )}
    </>
  );
}
