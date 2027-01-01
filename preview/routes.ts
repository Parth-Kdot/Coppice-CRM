import { CHANGES, type Change, type Club, type CompanyKind } from "./changes";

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

// One stop of the walk: a page, in the club that shows it, for a company's page which company, and the
// entry to open there if one asks for that (`walk`).
export type Stop = { route: string; club: Club | null; company?: CompanyKind; open?: string; show?: string };

const sameStop = (a: Stop, b: Stop) => a.route === b.route && a.club === b.club && a.company === b.company && a.show === b.show;

// The stops in manifest order: every page with something to see on it.
export const STOPS: Stop[] = CHANGES.filter(isVisible).reduce<Stop[]>((stops, c) => {
  // The walk opens the page itself, not the section one entry sits in, but keeps what the page needs asked.
  const stop: Stop = { route: c.route as string, club: c.club ?? null, company: c.company, open: c.open?.startsWith("?") ? c.open : undefined, show: c.walk ? c.id : undefined };
  return stops.some((s) => sameStop(s, stop)) ? stops : [...stops, stop];
}, []);

// The links that take a reviewer to an entry, or to the walk's nth page.
export const linkTo = (change: Change) => `/preview-start/go?id=${change.id}`;
export const linkToStop = (stop: number) => `/preview-start/go?stop=${stop}`;
