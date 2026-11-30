import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it, test } from "vitest";
import { assertLocalBase } from "@/scripts/screenshot-guard";

// Guards for the README screenshots, the pilot notes and the screenshot script's address check.
// The pictures and notes are public, so these keep them small, real, referenced and free of
// contact details, and keep the script from ever opening anything but a local server.

const readme = readFileSync("README.md", "utf8");
const SHOTS_DIR = "docs/screenshots";
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const referenced = [...readme.matchAll(/\]\((docs\/screenshots\/[^)\s]+\.png)\)/g)].map(([, path]) => path);

// Text outside ``` fences, where code may legitimately hold arrows such as `=>`.
const prose = (text: string) => text.split(/^```.*$/m).filter((_, index) => index % 2 === 0).join("\n");

// The section of `text` that starts at `heading` and runs to the next heading of any level.
const section = (text: string, heading: string) => {
  const start = text.indexOf(heading);
  expect(start, `${heading} is missing`).toBeGreaterThanOrEqual(0);
  const rest = text.slice(start + heading.length);
  const next = rest.search(/^#{1,6} /m);
  return next === -1 ? rest : rest.slice(0, next);
};

describe("README screenshots", () => {
  it("shows at least one screenshot", () => {
    expect(referenced.length).toBeGreaterThan(0);
  });

  test.for(referenced)("%s exists, is a PNG and is at most 600 KB", (path) => {
    expect(existsSync(path)).toBe(true);
    expect(readFileSync(path).subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    expect(statSync(path).size).toBeLessThanOrEqual(600 * 1024);
  });

  it("leaves no picture in docs/screenshots unreferenced", () => {
    const onDisk = readdirSync(SHOTS_DIR).map((name) => `${SHOTS_DIR}/${name}`);
    expect(onDisk.sort()).toEqual([...new Set(referenced)].sort());
  });

  it("gives every picture alt text", () => {
    for (const [, alt] of readme.matchAll(/!\[([^\]]*)\]\(docs\/screenshots\//g)) expect(alt.trim().length).toBeGreaterThan(10);
  });
});

describe("assertLocalBase", () => {
  test.for(["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000", "https://localhost:3000/demo-riverbend"])(
    "accepts %s",
    (value) => {
      expect(assertLocalBase(value)).toBeInstanceOf(URL);
    },
  );

  test.for([
    "https://boilerpitch.vercel.app",
    "http://localhost.example.com",
    "http://127.0.0.1.nip.io",
    "http://user:pw@localhost:3000",
    "http://user@localhost:3000",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "ws://localhost:3000",
    "",
    "not a url",
  ])("refuses %j", (value) => {
    expect(() => assertLocalBase(value)).toThrow(/^Refusing to take screenshots/);
  });

  it("never repeats the whole address in its message", () => {
    expect(() => assertLocalBase("https://example.com/path?token=secret-value")).toThrow(/^(?!.*secret-value)/);
  });
});

describe("docs/PILOT_NOTES.md", () => {
  const path = "docs/PILOT_NOTES.md";

  it("exists with the runbook sections and the workspace creation question", () => {
    const notes = readFileSync(path, "utf8");
    for (const heading of ["## Runbook", "## What to watch", "## Rules for the week", "## Log", "## After the pilot"]) {
      expect(notes).toContain(heading);
    }
    expect(notes).toContain("Option A");
    expect(notes).toContain("Option B");
  });

  // The real pilot log is private. This file is public, so nothing in it may look like a contact.
  it("holds no email address or phone number", () => {
    const notes = readFileSync(path, "utf8");
    expect(notes).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    expect(notes).not.toMatch(/\+?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/);
    expect(notes).not.toMatch(/\+\d[\d\s().-]{7,}\d/);
  });
});

describe("README and pilot notes wording", () => {
  test.for(["README.md", "docs/PILOT_NOTES.md"])("%s has no em dash or arrow outside code", (path) => {
    const text = prose(readFileSync(path, "utf8")).replace(/`[^`\n]*`/g, "");
    expect(text).not.toMatch(/\u2014|\u2192/);
    expect(text).not.toMatch(/->|=>/);
  });

  // Owner decision of Nov 23, 2026, pinned in tests/claims.test.ts: you may log on your own lapsed
  // claim while nobody else has claimed the company, and the log renews it.
  it("states the own-lapsed-claim logging rule in the Claims bullet and in How a claim works", () => {
    const claimsBullet = readme.split("\n").find((line) => line.startsWith("- **Claims.**")) ?? "";
    expect(claimsBullet).toContain("nobody has claimed it since");
    expect(claimsBullet).toContain("nothing is saved");
    const howItWorks = section(readme, "### How a claim works");
    expect(howItWorks).toContain("nobody has claimed it since");
    expect(howItWorks).toContain("tests/claims.test.ts");
  });
});
