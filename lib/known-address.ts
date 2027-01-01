// Which addresses can lead anywhere, judged by their shape alone (no database), so proxy.ts can answer
// the rest with a real 404 status. Once a page under app/(app) starts streaming its loading state the
// status is already 200, so the page itself is too late to say it.
//
// A new top-level page or public file must be added here; tests/known-address.test.ts reads the app and
// public folders and fails when one is missing.

// One address each, with nothing below it.
const PAGES = new Set([
  "agent", "agent.json", "apple-icon.png", "coppice-import-template.csv", "favicon.ico", "icon.svg", "llms.txt", "manifest.webmanifest",
  "opengraph-image.png", "privacy", "robots.txt", "signin", "sitemap.xml", "terms", "try", "workspaces",
]);
// Addresses with more below them.
const FOLDERS = new Set([".well-known", "api", "icons", "landing", "oauth", "skills", "video"]);
// A workspace's id: 32 random letters and digits, or one that starts with "demo-" for a demo workspace. The
// shortest length allowed here is well under that, so no real id is ever refused.
const WORKSPACE_ID = /^(demo-.+|[\w-]{16,})$/;

export function couldExist(pathname: string): boolean {
  const [first, ...rest] = pathname.split("/").filter(Boolean);
  if (first === undefined) return true;
  // The framework's and the host's own addresses (/_next, /_vercel).
  if (first.startsWith("_")) return true;
  if (PAGES.has(first)) return rest.length === 0;
  return FOLDERS.has(first) || WORKSPACE_ID.test(first);
}
