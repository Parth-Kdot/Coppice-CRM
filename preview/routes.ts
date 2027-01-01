import { CHANGES, type Change } from "./changes";

// Small reads of the manifest shared by the overlay, /changes and /preview-start/go.

// Whether an address is the page a route pattern names: "/[workspaceId]/board" matches "/abc123/board".
export function matchesRoute(route: string, pathname: string): boolean {
  const want = route.split("/").filter(Boolean);
  const have = pathname.split("/").filter(Boolean);
  if (want.length !== have.length) return false;
  return want.every((part, i) => (part.startsWith("[") ? have[i].length >= 16 || have[i].startsWith("demo-") : part === have[i]));
}

// The entry's number: its place in the manifest. The red tag and the /changes page show the same one.
export const numberOf = (change: Change) => CHANGES.indexOf(change) + 1;

export const isVisible = (change: Change) => change.kind !== "behind the scenes" && change.route !== null;

// The entries to look for on a page.
export const changesOn = (pathname: string): Change[] =>
  CHANGES.filter((c) => isVisible(c) && (matchesRoute(c.route as string, pathname) || (c.everywhere && matchesRoute("/[workspaceId]", `/${pathname.split("/")[1]}`))));

// The stops of the walk, in manifest order: every page with something to see on it.
export const STOPS: string[] = [...new Set(CHANGES.filter(isVisible).map((c) => c.route as string))];

// The links that take a reviewer to an entry, or to the walk's nth page, in whatever club they have open.
export const linkTo = (change: Change) => `/preview-start/go?id=${change.id}`;
export const linkToStop = (stop: number) => `/preview-start/go?stop=${stop}`;
