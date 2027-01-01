// Whether an address can be a page at all. A single made-up segment (/pricing) matches the workspace
// route, and every page streams, so by the time it turns out there is no such workspace the response
// has already said 200. proxy.ts asks this first and sends the same "Page not found" page with a
// 404, which is what link checkers, crawlers and agents read.
//
// It only ever changes the status, never what is shown, so a mistake here can't hide a page.

// The first segments that are pages, routes or folders of files. tests/known-path.test.ts compares
// them with app/ and public/.
const FIRST = new Set(["agent", "api", "changes", "oauth", "preview-start", "privacy", "signin", "skills", "terms", "try", "video", "workspaces", "icons", "landing"]);

// A workspace's id is a long random string; the seeded demo's starts with "demo-".
const isWorkspaceId = (segment: string) => segment.length >= 16 || segment.startsWith("demo-");

export function knownPath(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? "";
  // The landing page, and files at the top (robots.txt, icon.svg, .well-known).
  return first === "" || first.includes(".") || first.startsWith("_next") || FIRST.has(first) || isWorkspaceId(first);
}
