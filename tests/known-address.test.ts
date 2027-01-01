import { readdirSync } from "node:fs";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { couldExist } from "@/lib/known-address";
import { proxy } from "@/proxy";

// The first part of every address the app and public folders answer.
const METADATA: Record<string, string> = { "robots.ts": "robots.txt", "sitemap.ts": "sitemap.xml", "manifest.ts": "manifest.webmanifest" };
const IMAGES = /^(favicon|icon|apple-icon|opengraph-image)\.(ico|svg|png)$/;
function topLevel(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith("(")) return topLevel(`${dir}/${entry.name}`);
    if (entry.name.startsWith("[") || entry.name === "missing") return [];
    if (entry.isDirectory() || IMAGES.test(entry.name)) return [entry.name];
    return METADATA[entry.name] ?? [];
  });
}

describe("which addresses can lead anywhere", () => {
  it("knows every top-level page, metadata file and public file", () => {
    const names = [...topLevel("app"), ...readdirSync("public")];
    expect(names).toContain("signin");
    expect(names.filter((name) => !couldExist(`/${name}`))).toEqual([]);
  });

  it.each(["/", "/demo-riverbend", "/demo-t4451XWl_PjTmUcJ/board", "/Zb3kQ9xYw2LmN8pRtV5sUa7cD1eF4gHj/companies/c1", "/skills/index.txt", "/oauth/consent", "/_next/data"])("lets %s through", (path) => {
    expect(couldExist(path)).toBe(true);
  });

  it.each(["/nope", "/w/anything", "/wp-login.php", "/privacy/old", "/pricing"])("answers %s with the not-found page and a 404", (path) => {
    expect(couldExist(path)).toBe(false);
    const response = proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(response.status).toBe(404);
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/missing");
    expect(response.headers.get("Content-Security-Policy")).toContain("nonce-");
  });
});
