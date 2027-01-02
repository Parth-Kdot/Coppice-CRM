import { createRequire } from "node:module";
import { CHANGES } from "./changes.ts";
import { isVisible, STOPS } from "./routes.ts";

// Playwright is not one of the app's own packages: point NODE_PATH at a folder that has it.
const { chromium } = createRequire(import.meta.url)("playwright");

// Walks the whole review the way a person does, on a wide screen and a phone, and prints every entry
// that no page outlines. Needs a review server running:
//   NODE_PATH=<folder> BASE=http://localhost:3109 npx tsx --tsconfig tsconfig.json preview/check.mjs
const BASE = process.env.BASE ?? "http://localhost:3109";
const SHOTS = process.env.SHOTS;

async function walk(width) {
  const phone = width < 600;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height: phone ? 780 : 800 }, isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`${new URL(page.url()).pathname}: ${m.text().slice(0, 200)}`));
  page.on("pageerror", (e) => problems.push(`${new URL(page.url()).pathname}: ${e.message}`));

  const shown = () =>
    page.evaluate(
      (list) => list.filter((c) => [...document.querySelectorAll(c.selector)].some((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 2)).map((c) => c.id),
      CHANGES.filter(isVisible).map((c) => ({ id: c.id, selector: c.selector })),
    );

  await page.goto(`${BASE}/preview-start`);
  const t = Date.now();
  await Promise.all([page.waitForURL((url) => !url.pathname.startsWith("/preview-start")), page.getByRole("button", { name: "Start the review" }).click()]);
  console.log(`\n== ${width}: clubs opened in ${Date.now() - t} ms`);

  const onWalk = new Set();
  for (let stop = 0; stop < STOPS.length; stop++) {
    await page.waitForTimeout(STOPS[stop].show ? 4000 : 1200);
    const here = await shown();
    here.forEach((id) => onWalk.add(id));
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    console.log(`${stop} ${STOPS[stop].club ?? "any"} ${STOPS[stop].route} ${STOPS[stop].company ?? ""} -> ${new URL(page.url()).pathname} (${here.length})${sideways > 0 ? ` SIDEWAYS ${sideways}` : ""}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/walk-${String(stop).padStart(2, "0")}-${width}.png` });
    await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Next page with changes" }).click()]);
  }
  console.log("end:", page.url());

  const nowhere = [];
  const byLink = [];
  for (const c of CHANGES.filter((c) => isVisible(c) && !onWalk.has(c.id))) {
    await page.goto(`${BASE}/preview-start/go?id=${c.id}`);
    let found = false;
    for (let tries = 0; tries < 12 && !found; tries++) {
      await page.waitForTimeout(300);
      found = (await shown()).includes(c.id);
    }
    (found ? byLink : nowhere).push(c.id);
  }
  console.log(`on the walk: ${onWalk.size}\nopened by their link: ${byLink.join(", ")}\nNOWHERE: ${nowhere.map((id) => `${id} (${CHANGES.find((c) => c.id === id)?.reach ?? "no instructions"})`).join("\n  ")}`);
  console.log(`errors:\n  ${[...new Set(problems)].slice(0, 15).join("\n  ")}`);
  await browser.close();
}

for (const width of (process.env.WIDTHS ?? "1280,375").split(",").map(Number)) await walk(width);
