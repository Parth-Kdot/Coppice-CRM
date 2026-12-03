import type { AiFeature } from "@/generated/prisma/enums";

// What the AI "says" in the public try-it workspace (lib/demo/create.ts). No model is called there:
// runAi (lib/ai/run.ts) hands back these replies instead, checked against the feature's own schema
// and rules exactly like a real reply, so the screens behave as they would with AI on. A feature
// with no scripted reply here says DEMO_AI_MESSAGE instead.

export const DEMO_AI_MESSAGE = "In the demo workspace, AI replies are scripted, and this feature has no script. Sign in with Google to use it for real.";

const brief = {
  paragraphs: [
    {
      segments: [
        { text: "Start with the sponsors who replied and are waiting on you, then clear the follow-ups that came due before you add anyone new.", fact: null },
      ],
    },
    {
      segments: [
        { text: "Committed sponsors are the best source of introductions. Ask them who else in their industry might want to back the car.", fact: null },
      ],
    },
  ],
};

const SCRIPTED: Partial<Record<AiFeature, unknown>> = {
  DRAFT: {
    variants: [
      {
        angle: "Lead with the race",
        subject: "Sponsoring an electric race car this season",
        body: "Hi {{firstName}},\n\nI'm on the sponsorship team at {{orgName}}. Our students design, build and race a single-seat electric car, and this season's build is under way.\n\nWould you be open to a short call about a partnership? I can also send our sponsorship packet first if that's easier.\n\nThanks,\n{{senderName}}\n{{orgName}}",
      },
      {
        angle: "Simple ask: the packet",
        subject: "Our sponsorship packet",
        body: "Hi {{firstName}},\n\nI'd love to send you the {{orgName}} sponsorship packet. It covers what we build, where we race and how partners are recognized on the car.\n\nShould I send it to you, or is there someone better to talk to?\n\n{{senderName}}\n{{orgName}}",
      },
    ],
  },
  CLAIM_CHECK: { issues: [] },
  WEEKLY_BRIEF: brief,
  SCORECARD_EXPLAIN: brief,
};

export const scriptedReply = (feature: AiFeature): unknown => SCRIPTED[feature];
export const SCRIPTED_MODEL = "scripted-demo";
