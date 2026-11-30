// `npm run screenshots`: retake the README screenshots in docs/screenshots from the demo workspace.
//
// Local only. It rebuilds the demo workspace (the same as `npm run db:seed`), signs in as the
// made-up demo people with the test session helper, opens each page in headless Chrome through
// Chrome's own debugging protocol, and saves a PNG per page. It needs a production server of this
// checkout already running on this machine (README, Commands, says how to start one) and Chrome.
//
// Safety, in the order it runs:
// - Both database URLs and the server address must be local, checked before the database client,
//   a session or Chrome is loaded. The address of every page is checked again before it opens.
// - No AI call can happen. Ask Coppice starter chips are fixed intents that code answers, and the
//   capture server is started with dummy Gemini and Groq keys aimed at a closed port.
// - Every shot gets its own browser context, so two people's sign-ins never mix.
// - The three AI results it shows (a Scout run, the Monday brief, a company brief) are stored rows
//   from scripts/screenshot-fixtures.ts, written the way a finished call leaves them.
// - Whatever it changed is put back at the end, even after a failure: the sessions it made are
//   deleted, Dana's demo Ask Coppice threads and the fixture rows are deleted, and the AI switch
//   goes back to how it was.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertLocalDatabases } from "../prisma/seed-guard";
import { assertLocalBase } from "./screenshot-guard";

const OUT_DIR = "docs/screenshots";
const MAX_BYTES = 600 * 1024;
const COOKIE_NAME = "better-auth.session_token";
const WAIT_MS = 10_000;

const DESKTOP = { width: 1280, height: 800, mobile: false };
const PHONE = { width: 375, height: 812, mobile: true };
type Viewport = typeof DESKTOP;

type Person = "dana" | "marcus" | "priya";
const USER_IDS: Record<Person, string> = {
  dana: "demo-user-dana",
  marcus: "demo-user-marcus",
  priya: "demo-user-priya",
};

type Shot = {
  file: string;
  person: Person;
  path: string;
  viewport: Viewport;
  // Text that must be on the page before the picture is taken, so a loading skeleton never is.
  waitFor: string;
  // Buttons pressed in order before the picture, each followed by text that must then appear.
  // `mustSeeFirst` must already be on the page before the press.
  clicks?: { button: string; exact: boolean; mustSeeFirst?: string; after: string }[];
  // A closed <details> with this id is opened before the picture.
  openDetails?: string;
  // The element scrolled to the top of the window before the picture.
  scrollTo?: string;
  // Only this element is photographed, at its full height, with a small margin around it.
  clip?: string;
  // The workspace's AI switch is on for this shot only.
  ai?: boolean;
};

const W = "/demo-riverbend";
// demo-co-12 is "Quillon Software", which Marcus holds. demo-co-10 is its look-alike, "Quillon Software Inc.".
const HELD = `${W}/companies/demo-co-12`;

const SHOTS: Shot[] = [
  { file: "queue.png", person: "marcus", path: W, viewport: DESKTOP, waitFor: "Quillon Software" },
  { file: "board.png", person: "dana", path: `${W}/board`, viewport: DESKTOP, waitFor: "In conversation" },
  { file: "company-claimed.png", person: "marcus", path: HELD, viewport: DESKTOP, waitFor: "Log outreach" },
  { file: "company-held.png", person: "priya", path: HELD, viewport: DESKTOP, waitFor: "Marcus" },
  { file: "stats.png", person: "dana", path: `${W}/stats`, viewport: DESKTOP, waitFor: "Reply rate" },
  {
    file: "ask.png",
    person: "dana",
    path: `${W}/ask`,
    viewport: DESKTOP,
    waitFor: "Try one of these",
    clicks: [{ button: "Who's overdue?", exact: true, mustSeeFirst: "Try one of these", after: "These are the companies whose follow-up date has arrived." }],
    ai: true,
  },
  { file: "prospects.png", person: "dana", path: `${W}/prospects`, viewport: DESKTOP, waitFor: "Harrowgate Instruments", ai: true },
  { file: "weekly-brief.png", person: "dana", path: W, viewport: DESKTOP, waitFor: "Last week the team logged", openDetails: "monday-brief", ai: true },
  {
    file: "company-brief.png",
    person: "dana",
    path: "", // filled in at run time: the brief's company is found by name
    viewport: DESKTOP,
    waitFor: "Copperleaf Energy",
    clicks: [{ button: "AI tools", exact: false, after: "Campus ties" }],
    clip: "article.lg-brief-card",
    ai: true,
  },
  { file: "capsule.png", person: "dana", path: `${W}/capsule`, viewport: DESKTOP, waitFor: "Time Capsule" },
  { file: "queue-phone.png", person: "marcus", path: W, viewport: PHONE, waitFor: "Quillon Software" },
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// --- A small client for Chrome's debugging protocol, over Node's built-in WebSocket. ---

type Pending = { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void };
type Listener = { method: string; sessionId?: string; resolve: () => void };

class Cdp {
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners: Listener[] = [];

  private constructor(private socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        method?: string;
        sessionId?: string;
        result?: Record<string, unknown>;
        error?: { message: string };
      };
      if (message.id !== undefined) {
        const waiting = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) waiting?.reject(new Error(message.error.message));
        else waiting?.resolve(message.result ?? {});
        return;
      }
      this.listeners = this.listeners.filter((listener) => {
        const match = listener.method === message.method && listener.sessionId === message.sessionId;
        if (match) listener.resolve();
        return !match;
      });
    });
  }

  static async connect(url: string): Promise<Cdp> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("Could not connect to Chrome.")), { once: true });
    });
    return new Cdp(socket);
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as T), reject });
    });
  }

  // Register before sending the command that causes the event, or the event can be missed.
  waitFor(method: string, sessionId: string, timeoutMs = 30_000): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${method}.`)), timeoutMs);
      this.listeners.push({ method, sessionId, resolve: () => (clearTimeout(timer), resolve()) });
    });
  }

  close() {
    this.socket.close();
  }
}

// Starts headless Chrome on a random debugging port with a throwaway profile, and returns the
// debugging address it prints. The address must be on 127.0.0.1.
async function startChrome(profileDir: string): Promise<{ chrome: ChildProcess; wsUrl: string }> {
  const flags = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--hide-scrollbars",
    "--mute-audio",
    ...(process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
  ];
  const chrome = spawn(process.env.CHROME_PATH ?? "google-chrome", flags, { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise<string>((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => reject(new Error("Chrome did not start within 20 seconds. Set CHROME_PATH to its binary.")), 20_000);
    chrome.on("error", () => (clearTimeout(timer), reject(new Error("Could not start Chrome. Set CHROME_PATH to its binary."))));
    chrome.stderr?.on("data", (chunk: Buffer) => {
      seen += chunk.toString();
      const match = /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/.exec(seen);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
  });
  return { chrome, wsUrl };
}

// Asks Chrome to quit and waits until it has, up to 5 seconds, so its profile folder can be removed.
async function stopChrome(chrome: ChildProcess | null) {
  if (!chrome || chrome.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => chrome.once("exit", () => resolve()));
  chrome.kill();
  await Promise.race([exited, sleep(5_000)]);
}

// --- One screenshot ---

async function evaluate<T>(cdp: Cdp, sessionId: string, expression: string): Promise<T> {
  const result = await cdp.send<{ result: { value?: T }; exceptionDetails?: unknown }>(
    "Runtime.evaluate",
    { expression, awaitPromise: true, returnByValue: true },
    sessionId,
  );
  if (result.exceptionDetails) throw new Error("A check on the page failed to run.");
  return result.result.value as T;
}

// Runs a fixed function on the page with its values passed as arguments, so no value is ever
// pasted into code the page runs.
async function callOnPage<T>(cdp: Cdp, sessionId: string, fn: string, ...args: (string | boolean)[]): Promise<T> {
  const target = await cdp.send<{ result: { objectId?: string } }>("Runtime.evaluate", { expression: "globalThis" }, sessionId);
  if (!target.result.objectId) throw new Error("Could not reach the page.");
  const result = await cdp.send<{ result: { value?: T }; exceptionDetails?: unknown }>(
    "Runtime.callFunctionOn",
    { functionDeclaration: fn, objectId: target.result.objectId, arguments: args.map((value) => ({ value })), awaitPromise: true, returnByValue: true },
    sessionId,
  );
  if (result.exceptionDetails) throw new Error("A step on the page failed to run.");
  return result.result.value as T;
}

const PRESS_BUTTON = `function (label, exact) {
  const b = [...document.querySelectorAll("button")].find((el) => (exact ? el.innerText.trim() === label : el.innerText.trim().startsWith(label)));
  if (!b) return false;
  b.click();
  return true;
}`;
const OPEN_DETAILS = `function (id) {
  const d = document.getElementById(id);
  if (!(d instanceof HTMLDetailsElement)) return false;
  d.open = true;
  return true;
}`;
const SCROLL_TO = `function (selector) {
  const el = document.querySelector(selector);
  if (!el) return false;
  el.scrollIntoView({ block: "start" });
  return true;
}`;
const BOX_OF = `function (selector) {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height };
}`;

const bodyText = (cdp: Cdp, sessionId: string) => evaluate<string>(cdp, sessionId, "document.body ? document.body.innerText : ''");

async function waitForText(cdp: Cdp, sessionId: string, text: string, file: string) {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if ((await bodyText(cdp, sessionId)).includes(text)) return;
    await sleep(250);
  }
  throw new Error(`${file}: "${text}" never appeared on the page.`);
}

async function takeShot(cdp: Cdp, base: URL, shot: Shot, cookie: string) {
  const { browserContextId } = await cdp.send<{ browserContextId: string }>("Target.createBrowserContext", { disposeOnDetach: true });
  try {
    const { targetId } = await cdp.send<{ targetId: string }>("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await cdp.send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);
    await cdp.send("Network.enable", {}, sessionId);
    await cdp.send(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }] },
      sessionId,
    );
    await cdp.send(
      "Emulation.setDeviceMetricsOverride",
      { width: shot.viewport.width, height: shot.viewport.height, deviceScaleFactor: 1, mobile: shot.viewport.mobile },
      sessionId,
    );
    // Set by address rather than domain, so it works for any of the three local host names.
    await cdp.send("Network.setCookie", { name: COOKIE_NAME, value: cookie, url: base.origin, httpOnly: true, sameSite: "Lax" }, sessionId);

    const target = assertLocalBase(new URL(shot.path, base).href);
    const loaded = cdp.waitFor("Page.loadEventFired", sessionId);
    await cdp.send("Page.navigate", { url: target.href }, sessionId);
    await loaded;
    await evaluate(cdp, sessionId, "document.fonts.ready.then(() => true)");
    await sleep(800);

    // A sign-in page or a redirect would otherwise be photographed as if it were the screen.
    const where = await evaluate<string>(cdp, sessionId, "location.href");
    if (assertLocalBase(where).pathname !== target.pathname) throw new Error(`${shot.file}: Not signed in (the page moved elsewhere).`);
    const title = await evaluate<string>(cdp, sessionId, "document.title");
    if (!title.includes("Riverbend")) throw new Error(`${shot.file}: the page is not in the demo workspace.`);
    await waitForText(cdp, sessionId, shot.waitFor, shot.file);

    for (const click of shot.clicks ?? []) {
      // For Ask Coppice this proves the thread started empty, so the starter chips are what the picture shows.
      if (click.mustSeeFirst && !(await bodyText(cdp, sessionId)).includes(click.mustSeeFirst)) {
        throw new Error(`${shot.file}: "${click.mustSeeFirst}" is not showing before the press.`);
      }
      const clicked = await callOnPage<boolean>(cdp, sessionId, PRESS_BUTTON, click.button, click.exact);
      if (!clicked) throw new Error(`${shot.file}: no "${click.button}" button.`);
      await waitForText(cdp, sessionId, click.after, shot.file);
      await sleep(800);
    }
    if (shot.openDetails) {
      const opened = await callOnPage<boolean>(cdp, sessionId, OPEN_DETAILS, shot.openDetails);
      if (!opened) throw new Error(`${shot.file}: no section with the id ${shot.openDetails}.`);
      await sleep(400);
    }
    if (shot.scrollTo) {
      const found = await callOnPage<boolean>(cdp, sessionId, SCROLL_TO, shot.scrollTo);
      if (!found) throw new Error(`${shot.file}: nothing matches ${shot.scrollTo} to scroll to.`);
      await sleep(400);
    }

    if ((await bodyText(cdp, sessionId)).includes("need a Groq key")) {
      throw new Error(`${shot.file}: the page shows the Groq key hint. Start the server with the capture settings in the README.`);
    }

    let clip: { x: number; y: number; width: number; height: number; scale: number } | undefined;
    if (shot.clip) {
      const box = await callOnPage<{ x: number; y: number; width: number; height: number } | null>(cdp, sessionId, BOX_OF, shot.clip);
      if (!box) throw new Error(`${shot.file}: nothing matches ${shot.clip} to photograph.`);
      const margin = 16;
      clip = { x: Math.max(0, box.x - margin), y: Math.max(0, box.y - margin), width: box.width + 2 * margin, height: box.height + 2 * margin, scale: 1 };
    }
    const { data } = await cdp.send<{ data: string }>(
      "Page.captureScreenshot",
      clip ? { format: "png", clip, captureBeyondViewport: true } : { format: "png" },
      sessionId,
    );
    const png = Buffer.from(data, "base64");
    if (png.length > MAX_BYTES) throw new Error(`${shot.file} is ${Math.round(png.length / 1024)} KB, over the 600 KB limit.`);
    writeFileSync(join(OUT_DIR, shot.file), png);
    console.log(`saved ${OUT_DIR}/${shot.file} (${Math.round(png.length / 1024)} KB)`);
  } finally {
    await cdp.send("Target.disposeBrowserContext", { browserContextId }).catch(() => undefined);
  }
}

// --- The run ---

async function main() {
  // First, before the database client is even loaded, and before anything is opened.
  assertLocalDatabases();
  const base = assertLocalBase(process.env.SCREENSHOT_BASE_URL ?? "http://localhost:3000");
  const ping = await fetch(new URL("/signin", base)).catch(() => null);
  if (!ping || ping.status !== 200) {
    throw new Error("Start a production server first (npm run build, then npm start with the capture settings in the README).");
  }

  const { seedDemo, DEMO_WORKSPACE_ID } = await import("../prisma/seed-demo");
  const { prisma, withTenant } = await import("@/lib/db");
  const { signedInHeaders } = await import("../tests/helpers/session");
  const { addFixtures, removeFixtures, BRIEF_COMPANY_NAME } = await import("./screenshot-fixtures");

  const dana = { userId: USER_IDS.dana, workspaceId: DEMO_WORKSPACE_ID, role: "owner" as const };
  const deleteDanaThreads = () =>
    withTenant(dana, (tx) => tx.copilotThread.deleteMany({ where: { workspaceId: DEMO_WORKSPACE_ID, userId: USER_IDS.dana } }));

  const minted: string[] = [];
  let aiWas: boolean | null = null;
  let chrome: ChildProcess | null = null;
  let cdp: Cdp | null = null;
  const profileDir = mkdtempSync(join(tmpdir(), "coppice-shots-"));

  try {
    await seedDemo();
    // Rows a crashed earlier run may have left go first, so the fixed ids are free.
    await removeFixtures(dana);
    await addFixtures(dana);
    const briefCompany = await withTenant(dana, (tx) =>
      tx.company.findFirstOrThrow({ where: { workspaceId: DEMO_WORKSPACE_ID, name: BRIEF_COMPANY_NAME }, select: { id: true } }),
    );
    for (const shot of SHOTS) if (shot.file === "company-brief.png") shot.path = `${W}/companies/${briefCompany.id}`;
    const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: DEMO_WORKSPACE_ID }, select: { aiEnabled: true } });
    aiWas = workspace.aiEnabled;

    const cookies = new Map<Person, string>();
    for (const person of new Set(SHOTS.map((shot) => shot.person))) {
      const headers = await signedInHeaders(USER_IDS[person]);
      const header = headers.get("set-cookie") ?? headers.get("cookie") ?? "";
      const match = /(?:^|[;,]\s*)([^=;,\s]+)=([^;,\s]+)/.exec(header);
      if (!match) throw new Error("The test session helper returned no cookie.");
      const [, name, value] = match;
      if (name.startsWith("__Secure-")) throw new Error('The session cookie is a secure one. Set BETTER_AUTH_URL="http://localhost:3000" in .env.');
      if (name !== COOKIE_NAME) throw new Error(`Unexpected session cookie name ${name}.`);
      // The cookie value is the session token, a dot, then its signature.
      minted.push(decodeURIComponent(value).split(".")[0]);
      cookies.set(person, value);
    }

    mkdirSync(OUT_DIR, { recursive: true });
    const started = await startChrome(profileDir);
    chrome = started.chrome;
    cdp = await Cdp.connect(started.wsUrl);

    for (const shot of SHOTS) {
      if (shot.ai) {
        await deleteDanaThreads();
        await prisma.workspace.update({ where: { id: DEMO_WORKSPACE_ID }, data: { aiEnabled: true } });
      }
      try {
        await takeShot(cdp, base, shot, cookies.get(shot.person)!);
      } finally {
        if (shot.ai) await prisma.workspace.update({ where: { id: DEMO_WORKSPACE_ID }, data: { aiEnabled: aiWas } });
      }
    }
  } finally {
    cdp?.close();
    await stopChrome(chrome);
    // Chrome can still be writing its profile for a moment after it exits, so this retries, and a
    // leftover temp folder never stops the database cleanup below.
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      console.error(`Could not remove the temporary Chrome profile at ${profileDir}.`);
    }
    if (minted.length > 0) {
      await prisma.session.deleteMany({ where: { userId: { in: Object.values(USER_IDS) }, token: { in: minted } } });
    }
    await deleteDanaThreads();
    await removeFixtures(dana);
    if (aiWas !== null) await prisma.workspace.update({ where: { id: DEMO_WORKSPACE_ID }, data: { aiEnabled: aiWas } });
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
