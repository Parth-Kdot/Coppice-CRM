import { afterEach, describe, expect, it, vi } from "vitest";
import { CHANGES } from "@/preview/changes";
import { mayOpenClubs, reviewMode } from "@/preview/mode";
import { changesOn, isVisible, matchesRoute, STOPS } from "@/preview/routes";

const env = (review: string, vercelEnv: string, vercel: string) => {
  vi.stubEnv("REVIEW_MODE", review);
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  vi.stubEnv("VERCEL", vercel);
};
const to = (host: string) => new Request("http://localhost/preview-start/open", { headers: { host } });

describe("review mode", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is never on in production, whatever REVIEW_MODE says", () => {
    env("1", "production", "1");
    expect(reviewMode()).toBe(false);
    expect(mayOpenClubs(to("localhost:3000"))).toBe(false);
  });

  it("is off without REVIEW_MODE=1", () => {
    for (const value of ["", "0", "true"]) {
      env(value, "preview", "1");
      expect(reviewMode(), value).toBe(false);
    }
  });

  it("is on in a preview, and off Vercel opens clubs for this machine only", () => {
    env("1", "preview", "1");
    expect(mayOpenClubs(to("coppice-git-review.vercel.app"))).toBe(true);
    expect(mayOpenClubs(to("coppicecrm.com"))).toBe(false);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "boilerpitch.vercel.app");
    expect(mayOpenClubs(to("boilerpitch.vercel.app"))).toBe(false);
    env("1", "", "");
    expect(mayOpenClubs(to("localhost:3109"))).toBe(true);
    expect(mayOpenClubs(to("coppicecrm.com"))).toBe(false);
    expect(mayOpenClubs(to("localhost.example.com"))).toBe(false);
  });
});

describe("the list of changes", () => {
  it("has a unique, plain id for every entry", () => {
    const ids = CHANGES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });

  it("says where every visible entry is", () => {
    for (const c of CHANGES.filter((c) => c.kind !== "behind the scenes")) {
      // One that no page here can show says when it does.
      if (c.route === null) {
        expect(c.reach, c.id).toBeTruthy();
        continue;
      }
      expect(c.route, c.id).toMatch(/^\//);
      expect(c.selector, c.id).toBeTruthy();
      expect(STOPS.some((stop) => stop.route === c.route && stop.club === (c.club ?? null)), c.id).toBe(true);
    }
  });

  it("finds a page's entries", () => {
    expect(matchesRoute("/", "/")).toBe(true);
    expect(matchesRoute("/[workspaceId]", "/signin")).toBe(false);
    expect(matchesRoute("/[workspaceId]/board", "/demo-abc/board")).toBe(true);
    expect(changesOn("/demo-abc/stats").filter((c) => !c.everywhere).every((c) => isVisible(c) && c.route === "/[workspaceId]/stats")).toBe(true);
  });
});
