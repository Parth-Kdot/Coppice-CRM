import { describe, expect, it } from "vitest";
import { paletteEntries } from "@/components/ledger/palette-pages";

// What "Go to" in the command palette finds, by the words people use for it.
const OWNER = { isOwner: true, askOn: true, scoutOn: true, demo: false };
const keys = (query: string, context = OWNER) => paletteEntries(query, context).map(({ entry }) => entry.key);

describe("the palette's pages, settings and actions", () => {
  it.each([
    ["time zone", "time-zone"],
    ["timezone", "time-zone"],
    ["change the time zone", "time-zone"],
    ["export", "export"],
    ["backup", "export"],
    ["download csv", "export"],
    ["template", "templates"],
    ["rename", "rename"],
    ["delete workspace", "delete-workspace"],
    ["delete my account", "account"],
    ["agents", "agents"],
    ["mcp", "agents"],
    ["chatgpt", "agents"],
    ["invite", "members"],
    ["colleague", "members"],
    ["remove member", "members"],
    ["claim window", "claim-window"],
    ["expiry", "claim-window"],
    ["ai", "ai"],
    ["research sources", "sources"],
    ["log out", "signout"],
    ["sign out", "signout"],
    ["followups", "yours"],
    ["follow ups", "yours"],
    ["sett", "settings"],
    ["spreadsheet", "import"],
    ["tutorial", "tour"],
  ])("%s", (query, key) => {
    expect(keys(query)[0]).toBe(key);
  });

  it("offers three things before anything is typed, and nothing for a company's name", () => {
    expect(keys("")).toEqual(["yours", "board", "new"]);
    expect(keys("ironwood insurance")).toEqual([]);
  });

  it("leaves out what a person can't use", () => {
    const officer = keys("settings", { ...OWNER, isOwner: false });
    for (const key of ["export", "rename", "delete-workspace"]) {
      expect(keys("settings")).toContain(key);
      expect(officer).not.toContain(key);
    }
    expect(officer).toContain("time-zone");
    expect(keys("sign out", { ...OWNER, demo: true })).toEqual([]);
    expect(keys("account", { ...OWNER, demo: true })).toEqual([]);
    expect(keys("ask coppice", { ...OWNER, askOn: false })).toEqual([]);
  });
});
