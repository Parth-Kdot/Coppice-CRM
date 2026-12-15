import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Every CSS file the app imports stays loaded after a client-side navigation, so a class name that two
// files both lay out (one as a grid row, one as an inline chip) breaks whichever page is visited second.
// This reads every CSS file under components/ and app/ and fails when the same bare class selector
// carries layout properties in more than one file.

const ROOT = path.resolve(__dirname, "..");

function cssFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(full);
    return entry.name.endsWith(".css") ? [full] : [];
  });
}

type Rule = { selector: string; body: string; inAtRule: boolean };

/** A small brace-matching reader: enough for the plain CSS these files hold (no strings with braces). */
function readRules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const stack: string[] = [];
  let buffer = "";
  for (const ch of text) {
    if (ch === "{") {
      stack.push(buffer.trim());
      buffer = "";
    } else if (ch === "}") {
      const selector = stack.pop();
      if (selector && !selector.startsWith("@") && buffer.trim()) {
        const inAtRule = stack.some((s) => /^@(media|container|supports)/.test(s));
        rules.push({ selector, body: buffer.trim(), inAtRule });
      }
      buffer = "";
    } else {
      buffer += ch;
    }
  }
  return rules;
}

const LAYOUT = /(?:^|;)\s*(display|grid-template-columns|grid-template-areas|grid-column|position|width|max-width|flex|flex-direction|float|columns)\s*:/;
// A bare class, optionally with pseudo-classes such as :hover or :last-child. Modifiers
// (attributes, :has(), descendants) are deliberate refinements and are left alone.
const BARE = /^\.([a-zA-Z0-9_-]+)((?::[a-z-]+)*)$/;

function layoutOwners(): Map<string, Set<string>> {
  const owners = new Map<string, Set<string>>();
  const files = [...cssFiles(path.join(ROOT, "components")), ...cssFiles(path.join(ROOT, "app"))];
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    for (const rule of readRules(fs.readFileSync(file, "utf8"))) {
      if (rule.inAtRule || !LAYOUT.test(rule.body)) continue;
      for (const part of rule.selector.split(",")) {
        const match = part.trim().match(BARE);
        if (!match) continue;
        const set = owners.get(match[1]) ?? new Set<string>();
        set.add(rel);
        owners.set(match[1], set);
      }
    }
  }
  return owners;
}

describe("global CSS class names", () => {
  test("no bare class is laid out by two different CSS files", () => {
    const clashes = [...layoutOwners()]
      .filter(([, files]) => files.size > 1)
      .map(([name, files]) => `.${name}: ${[...files].sort().join(", ")}`);
    expect(clashes).toEqual([]);
  });

  test("the fact sheet row and the number chip in explanations have different names", () => {
    const owners = layoutOwners();
    expect([...(owners.get("lg-factrow") ?? [])]).toEqual(["components/ledger/facts.css"]);
    expect([...(owners.get("lg-fact") ?? [])]).toEqual(["components/ledger/lab/lab.css"]);
  });

  test("the reader finds a clash when one exists", () => {
    const rules = readRules("@layer components { .a { display: grid; } @media (max-width: 1px) { .a { width: 1px; } } }");
    expect(rules).toEqual([
      { selector: ".a", body: "display: grid;", inAtRule: false },
      { selector: ".a", body: "width: 1px;", inAtRule: true },
    ]);
  });
});
