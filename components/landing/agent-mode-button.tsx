"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type MouseEvent } from "react";
import { REDUCED_MOTION, setupGsap } from "./motion";
import "./agent-mode.css";

// "Enable agent mode" under the hero's main button. It is a plain link to /agent, so it works with
// scripts off or reduced motion. With motion, the click plays a blackout first: darkness spreads
// from the button like an infection, cell by cell, with fragments of endpoints flickering at its
// edge, until the page is gone. Then /agent (black from its first paint) takes over, so the hand
// off is seamless. The animation draws on a canvas, so the strict CSP is untouched.

const CELL = 16;
const DURATION = 1.7;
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
    { x: width * 0.85, y: height * 0.2, delay: 0.35 },
    { x: width * 0.15, y: height * 0.9, delay: 0.5 },
    { x: width * 0.6, y: height * 0.95, delay: 0.6 },
  ];
  const far = Math.hypot(width, height);
  const cells: Cell[] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = c * CELL;
      const y = r * CELL;
      let at = Infinity;
      for (const s of seeds) {
        at = Math.min(at, s.delay + (Math.hypot(x - s.x, y - s.y) / far) * 1.1);
      }
      at += hash(c, r) * 0.28 + hash(r * 3, c * 7) * 0.12;
      cells.push({ x, y, at, glyph: GLYPHS[Math.floor(hash(c * 13, r * 5) * GLYPHS.length)] });
    }
  }
  const last = Math.max(...cells.map((cell) => cell.at));
  // Scale so the last cell falls just before the end.
  for (const cell of cells) cell.at = (cell.at / last) * (DURATION - 0.15);
  return cells.sort((a, b) => a.at - b.at);
}

export function AgentModeButton() {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (window.matchMedia(REDUCED_MOTION).matches) return;
    event.preventDefault();
    if (running) return;
    router.prefetch("/agent");
    const rect = event.currentTarget.getBoundingClientRect();
    setRunning(true);
    // The canvas mounts on the next frame.
    requestAnimationFrame(() => play(rect.left + rect.width / 2, rect.top + rect.height / 2));
  }

  function play(originX: number, originY: number) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      router.push("/agent");
      return;
    }
    const { gsap } = setupGsap();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    ctx.scale(ratio, ratio);
    ctx.font = `${CELL - 4}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = "top";

    const cells = planCells(width, height, originX, originY);
    let drawn = 0;
    const clock = { t: 0 };
    const page = document.querySelector<HTMLElement>(".ld");

    const tl = gsap.timeline({
      onComplete: () => router.push("/agent"),
    });
    // The page flinches as the infection takes hold.
    if (page) {
      tl.to(page, { filter: "saturate(0.2) contrast(1.3)", duration: 0.5, ease: "power2.in" }, 0);
    }
    tl.to(
      clock,
      {
        t: DURATION,
        duration: DURATION,
        ease: "sine.in",
        onUpdate: () => {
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
            if (age < 0.16) {
              ctx.fillStyle = age < 0.06 ? "#b6ff9c" : "#3c8a3a";
              ctx.fillText(cell.glyph, cell.x + 3, cell.y + 2);
            }
          }
          // A few endpoint words surface in the dark and sink again.
          if (Math.random() < 0.35 && drawn > 0) {
            const cell = cells[Math.floor(Math.random() * drawn)];
            ctx.fillStyle = "#2f6b2d";
            ctx.fillText(FRAGMENTS[Math.floor(Math.random() * FRAGMENTS.length)], cell.x, cell.y);
          }
        },
      },
      0,
    );
    tl.call(() => {
      ctx.fillStyle = "#050505";
      ctx.fillRect(0, 0, width, height);
    });
    tl.to({}, { duration: 0.25 });
  }

  return (
    <>
      <Link href="/agent" className="ld-agent-btn" onClick={onClick} aria-describedby="agent-mode-hint">
        <span className="ld-agent-dot" aria-hidden="true" />
        Enable agent mode
      </Link>
      <span id="agent-mode-hint" className="sr-only">
        Shows only what an AI agent needs: the endpoints and what each one does.
      </span>
      {running && <canvas ref={canvasRef} className="ld-blackout" aria-hidden="true" />}
      {running && (
        <p className="sr-only" role="status">
          Entering agent mode
        </p>
      )}
    </>
  );
}
