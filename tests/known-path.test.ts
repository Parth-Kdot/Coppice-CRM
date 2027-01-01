import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { knownPath } from "@/lib/known-path";

// Every top-level page folder and public file has to be on the list proxy.ts answers 404 from.
function appRoots(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    if (entry.name.startsWith("(")) return appRoots(join(dir, entry.name));
    return entry.name.startsWith("[") || entry.name.startsWith("_") ? [] : [entry.name];
  });
}

describe("knownPath", () => {
  it("knows every top-level page and public folder", () => {
    const roots = appRoots(join(process.cwd(), "app"));
    const folders = readdirSync(join(process.cwd(), "public"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    for (const root of [...roots, ...folders]) expect(knownPath(`/${root}`), root).toBe(true);
  });

  it("knows a workspace's pages and the home page", () => {
    for (const path of ["/", "/cmb1x2y3z0000abcd1234efgh/queue", "/demo-abcdef1234567890/board"]) expect(knownPath(path), path).toBe(true);
  });

  it("does not know a made-up address", () => {
    for (const path of ["/nonsense-xyz", "/a/b/c/d", "/wp-admin", "/w/anything"]) expect(knownPath(path), path).toBe(false);
  });
});
