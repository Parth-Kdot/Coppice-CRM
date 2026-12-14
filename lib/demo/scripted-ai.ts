import type { AiFeature } from "@/generated/prisma/enums";

// What the AI "says" in the public try-it workspace (lib/demo/create.ts). No model is called there:
// runAi (lib/ai/run.ts) hands back a scripted reply instead, checked against the feature's own
// schema and rules exactly like a real reply, so the screens behave as they would with AI on.
//
// Most features build their reply at the call site from the call's own inputs (RunOptions.demo),
// so it can name the real companies, notes and numbers: the builders live in lib/demo/scripts/.
// The fixed replies below are for features whose answer doesn't depend on the request. A feature
// the demo can't answer either way says DEMO_AI_MESSAGE; every feature the demo can reach has a
// script, so this is only a last resort.

export const DEMO_AI_MESSAGE = "The demo workspace couldn't put together an answer for this one. Sign in with Google to try it with real AI.";

const SCRIPTED: Partial<Record<AiFeature, unknown>> = {
  // A fallback only: the draft and template checks pass their own script (lib/demo/scripts/draft.ts
  // scriptedClaimCheck), which flags the one claim the scripted drafts make without a fact. The
  // rule checks (lib/claim-rules.ts) still run on whatever the visitor edits.
  CLAIM_CHECK: { issues: [] },
};

export const scriptedReply = (feature: AiFeature): unknown => SCRIPTED[feature];
export const hasStaticScript = (feature: AiFeature): boolean => SCRIPTED[feature] !== undefined;
export const SCRIPTED_MODEL = "scripted-demo";

// How long a scripted reply takes, so a loading state shows as it would for a real call. Tests
// don't wait.
export const SCRIPTED_PAUSE_MS = { min: 600, max: 1200 } as const;
export function scriptedPause(): Promise<void> {
  if (process.env.NODE_ENV === "test") return Promise.resolve();
  const ms = SCRIPTED_PAUSE_MS.min + Math.random() * (SCRIPTED_PAUSE_MS.max - SCRIPTED_PAUSE_MS.min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}
