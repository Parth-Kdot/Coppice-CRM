import type { DraftKind, Stage } from "@/generated/prisma/enums";

// The try-it workspace's Pitch Drafter (lib/drafts.ts). Pure: two variants written for the company
// in the request, by its name and industry, as a first touch or a follow-up that knows whether the
// company replied. Like a model's drafts, they greet and sign off through {{firstName}},
// {{senderName}} and {{orgName}}, which code fills in, and say nothing about the organization
// beyond what any sponsorship email says, so the Claim Checker has nothing to flag.

export type DraftScriptInput = {
  kind: DraftKind;
  company: { name: string; industry: string | null; stage: Stage };
  // Whether any earlier outreach got a reply, and whether the latest answer was a no.
  replied: boolean;
  declined: boolean;
  // The template the officer picked, as stored (with its placeholders), if any.
  template: string | null;
};

type Variant = { angle: string; subject: string; body: string };

const SIGN_OFF = "{{senderName}}\n{{orgName}}";

// "in electric vehicles", or nothing when the industry is unknown.
const inIndustry = (industry: string | null) => (industry?.trim() ? ` in ${industry.trim().toLowerCase()}` : "");

function firstTouch(name: string, industry: string | null): Variant[] {
  return [
    {
      angle: `Lead with why ${name} fits`,
      subject: `${name} and {{orgName}} this season`,
      body: `Hi {{firstName}},\n\nI'm on the sponsorship team at {{orgName}}. We reached out to ${name} because teams like ours learn a lot from companies working${inIndustry(industry)}, and we'd love to have you alongside us this season.\n\nWould you be open to a short call about a partnership?\n\nThanks,\n${SIGN_OFF}`,
    },
    {
      angle: "Simple ask: the sponsorship packet",
      subject: `A sponsorship packet for ${name}`,
      body: `Hi {{firstName}},\n\nI'd love to send ${name} the {{orgName}} sponsorship packet. It covers what we build, where we compete and how partners are recognized.\n\nShould I send it to you, or is there someone better at ${name} to talk to?\n\n${SIGN_OFF}`,
    },
  ];
}

function followUp(name: string, replied: boolean, declined: boolean): Variant[] {
  if (declined) {
    return [
      {
        angle: "Thank them, leave the door open",
        subject: `Thanks again, ${name}`,
        body: `Hi {{firstName}},\n\nThanks for getting back to us earlier, and I understand the timing didn't work for ${name}. If anything changes, we'd be glad to share an update on how our season is going.\n\n${SIGN_OFF}`,
      },
      {
        angle: "A smaller ask for later",
        subject: `A quick update for ${name}`,
        body: `Hi {{firstName}},\n\nI know sponsorship wasn't a fit last time. Would it be all right if I sent ${name} a short note at the end of our season, so you can see what we built?\n\n${SIGN_OFF}`,
      },
    ];
  }
  if (replied) {
    return [
      {
        angle: "Thank them and suggest a call",
        subject: `Next steps with ${name}`,
        body: `Hi {{firstName}},\n\nThanks for replying, it was great to hear from ${name}. Would a short call work to talk through what a partnership could look like?\n\n${SIGN_OFF}`,
      },
      {
        angle: "Thank them and send the packet",
        subject: `Our sponsorship packet for ${name}`,
        body: `Hi {{firstName}},\n\nThanks again for getting back to us. I can send the {{orgName}} sponsorship packet so your team at ${name} has everything in one place. Should I send it to you?\n\n${SIGN_OFF}`,
      },
    ];
  }
  return [
    {
      angle: "A gentle nudge",
      subject: `Following up, ${name}`,
      body: `Hi {{firstName}},\n\nI wanted to follow up on my earlier note about ${name} sponsoring {{orgName}}. Would a short call sometime soon work for you?\n\n${SIGN_OFF}`,
    },
    {
      angle: "An easier ask",
      subject: `Quick question for ${name}`,
      body: `Hi {{firstName}},\n\nIf a call is too much right now, could I simply send our sponsorship packet? It's a quick read and covers how partners are recognized.\n\n${SIGN_OFF}`,
    },
  ];
}

// The template's own wording for the first variant (it already greets and signs off through the
// placeholders), and the matching scripted variant for the second.
function fromTemplate(template: string, name: string, kind: DraftKind, base: Variant[]): Variant[] {
  return [{ angle: "Based on your template", subject: kind === "FIRST_TOUCH" ? `${name} and {{orgName}}` : `Following up, ${name}`, body: template.trim() }, base[0]];
}

export function scriptedDrafts(input: DraftScriptInput): { variants: Variant[] } {
  const name = input.company.name.trim();
  const replied = input.replied || input.company.stage === "REPLIED" || input.company.stage === "IN_CONVERSATION" || input.company.stage === "COMMITTED";
  const declined = input.declined || input.company.stage === "DECLINED";
  const base = input.kind === "FIRST_TOUCH" ? firstTouch(name, input.company.industry) : followUp(name, replied, declined);
  return { variants: input.template ? fromTemplate(input.template, name, input.kind, base) : base };
}
