import { afterEach, describe, expect, test, vi } from "vitest";
import { features, isFeatureOn } from "@/lib/features";

// The owner's feature switches: off unless the environment variable says 1 or true.

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("features", () => {
  test("both are off by default", () => {
    vi.stubEnv("COPPICE_SHOW_SCOUT", "");
    vi.stubEnv("COPPICE_SHOW_RESEARCH_BRIEF", "");
    expect(features()).toEqual({ SHOW_PROSPECT_SCOUT: false, SHOW_RESEARCH_BRIEF: false });
  });

  test.each([
    ["1", true],
    ["true", true],
    [" TRUE ", true],
    ["0", false],
    ["yes", false],
    ["", false],
  ])("COPPICE_SHOW_SCOUT=%j is %s", (value, on) => {
    vi.stubEnv("COPPICE_SHOW_SCOUT", value);
    expect(isFeatureOn("SHOW_PROSPECT_SCOUT")).toBe(on);
  });

  test("each switch reads its own variable", () => {
    vi.stubEnv("COPPICE_SHOW_SCOUT", "");
    vi.stubEnv("COPPICE_SHOW_RESEARCH_BRIEF", "1");
    expect(features()).toEqual({ SHOW_PROSPECT_SCOUT: false, SHOW_RESEARCH_BRIEF: true });
  });
});
