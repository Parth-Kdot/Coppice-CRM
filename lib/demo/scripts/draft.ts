import type { DraftKind, Stage } from "@/generated/prisma/enums";

// The try-it workspace's Pitch Drafter (lib/drafts.ts). Pure: two variants written for the company
// in the request, by its name and industry, as a first touch or a follow-up that knows whether the
// company replied. Like a model's drafts, they greet and sign off through {{firstName}},
// {{senderName}} and {{orgName}}, which code fills in. Each variant works in one or two of the
// workspace's verified facts, and one variant also makes a claim no fact backs (PLANTED_CLAIM), so
// the demo's Claim Checker (scriptedClaimCheck) has something real to flag, the way a model's
// draft sometimes would.

export type DraftScriptInput = {
  kind: DraftKind;
  company: { name: string; industry: string | null; stage: Stage };
  // Whether any earlier outreach got a reply, and whether the latest answer was a no.
  replied: boolean;
  declined: boolean;
  // The template the officer picked, as stored (with its placeholders), if any.
  template: string | null;
  // The workspace's verified facts, in order.
  facts?: readonly string[];
};

// A plausible line none of the demo's facts back, the kind of small slip a drafter makes, put in one
// draft so the fact check has something to show.
export const PLANTED_CLAIM = "Our team placed second at the regional race last spring";
const PLANTED_PROBLEM = "No verified fact mentions a result at a regional race.";

// "the club has 34 student members ...", ready to follow "A bit about us:".
const asClause = (fact: string) => {
  const t = fact.trim().replace(/\.+$/, "");
  return /^(?:The|Our|We)\b/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
};

// One or two facts for each variant: who the club is, then what a sponsor gets.
function factLines(facts: readonly string[]): [string, string] | null {
  if (facts.length === 0) return null;
  const about = facts.find((f) => /\bmembers?\b|designs|builds|races/i.test(f)) ?? facts[0];
  const offer = facts.find((f) => f !== about && /\$|tier|sponsor|logo|resume/i.test(f)) ?? facts.find((f) => f !== about) ?? about;
  return [`A bit about us: ${asClause(about)}.`, `For a sense of scale: ${asClause(offer)}.`];
}

// Adds the facts (and, to the second variant, the planted claim) after the greeting's first paragraph.
function withFacts(variants: Variant[], facts: readonly string[] | undefined, plant: boolean): Variant[] {
  const lines = factLines(facts ?? []);
  if (!lines) return variants;
  return variants.map((v, i) => {
    const extra = i === 0 ? lines[0] : `${lines[1]}${plant ? ` ${PLANTED_CLAIM}.` : ""}`;
    const parts = v.body.split("\n\n");
    // After "Hi {{firstName}}," and the opening paragraph.
    const at = Math.min(2, parts.length - 1);
    return { ...v, body: [...parts.slice(0, at), extra, ...parts.slice(at)].join("\n\n") };
  });
}

// The demo's Claim Checker: flags the planted claim wherever it appears in the masked emails, the
// way a model reading the facts would, and nothing else (the rule checks still run in the browser).
export function scriptedClaimCheck(emails: readonly string[]): { issues: { email: number; quote: string; problem: string }[] } {
  return {
    issues: emails.flatMap((text, i) => (text.includes(PLANTED_CLAIM) ? [{ email: i + 1, quote: PLANTED_CLAIM, problem: PLANTED_PROBLEM }] : [])),
  };
}

type Variant = { angle: string; subject: string; body: string };

const SIGN_OFF = "{{senderName}}\n{{orgName}}";

// "in electric vehicles", or nothing when the industry is unknown.
const inIndustry = (industry: string | null) => (industry?.trim() ? ` in ${industry.trim().toLowerCase()}` : "");

function firstTouch(name: string, industry: string | null): Variant[] {
  return [
    {
      angle: `Leads with why ${name} fits`,
      subject: `${name} and {{orgName}} this season`,
      body: `Hi {{firstName}},\n\nI'm on the sponsorship team at {{orgName}}. We reached out to ${name} because teams like ours learn a lot from companies working${inIndustry(industry)}, and we'd love to have you alongside us this season.\n\nWould you be open to a short call about a partnership?\n\nThanks,\n${SIGN_OFF}`,
    },
    {
      angle: "Leads with the sponsorship packet",
      subject: `A sponsorship packet for ${name}`,
      body: `Hi {{firstName}},\n\nI'd love to send ${name} the {{orgName}} sponsorship packet. It covers what we build, where we compete and how partners are recognized.\n\nShould I send it to you, or is there someone better at ${name} to talk to?\n\n${SIGN_OFF}`,
    },
  ];
}

function followUp(name: string, replied: boolean, declined: boolean): Variant[] {
  if (declined) {
    return [
      {
        angle: "Leads with thanks and leaves the door open",
        subject: `Thanks again, ${name}`,
        body: `Hi {{firstName}},\n\nThanks for getting back to us earlier, and I understand the timing didn't work for ${name}. If anything changes, we'd be glad to share an update on how our season is going.\n\n${SIGN_OFF}`,
      },
      {
        angle: "Leads with a smaller ask for later",
        subject: `A quick update for ${name}`,
        body: `Hi {{firstName}},\n\nI know sponsorship wasn't a fit last time. Would it be all right if I sent ${name} a short note at the end of our season, so you can see what we built?\n\n${SIGN_OFF}`,
      },
    ];
  }
  if (replied) {
    return [
      {
        angle: "Leads with thanks and suggests a call",
        subject: `Next steps with ${name}`,
        body: `Hi {{firstName}},\n\nThanks for replying, it was great to hear from ${name}. Would a short call work to talk through what a partnership could look like?\n\n${SIGN_OFF}`,
      },
      {
        angle: "Leads with thanks and offers the packet",
        subject: `Our sponsorship packet for ${name}`,
        body: `Hi {{firstName}},\n\nThanks again for getting back to us. I can send the {{orgName}} sponsorship packet so your team at ${name} has everything in one place. Should I send it to you?\n\n${SIGN_OFF}`,
      },
    ];
  }
  return [
    {
      angle: "Leads with a reminder of the last email",
      subject: `Following up, ${name}`,
      body: `Hi {{firstName}},\n\nI wanted to follow up on my earlier note about ${name} sponsoring {{orgName}}. Would a short call sometime soon work for you?\n\n${SIGN_OFF}`,
    },
    {
      angle: "Leads with an easier ask",
      subject: `Quick question for ${name}`,
      body: `Hi {{firstName}},\n\nIf a call is too much right now, could I simply send our sponsorship packet? It's a quick read and covers how partners are recognized.\n\n${SIGN_OFF}`,
    },
  ];
}

// The template's own wording for the first variant (it already greets and signs off through the
// placeholders), and the matching scripted variant for the second.
function fromTemplate(template: string, name: string, kind: DraftKind, base: Variant[]): Variant[] {
  return [{ angle: "Follows your template", subject: kind === "FIRST_TOUCH" ? `${name} and {{orgName}}` : `Following up, ${name}`, body: template.trim() }, base[0]];
}

export function scriptedDrafts(input: DraftScriptInput): { variants: Variant[] } {
  const name = input.company.name.trim();
  const replied = input.replied || input.company.stage === "REPLIED" || input.company.stage === "IN_CONVERSATION" || input.company.stage === "COMMITTED";
  const declined = input.declined || input.company.stage === "DECLINED";
  const base = input.kind === "FIRST_TOUCH" ? firstTouch(name, input.company.industry) : followUp(name, replied, declined);
  // A template is the club's own wording, so it is kept as written; the facts go in the other variant.
  if (input.template) {
    const [fromT, other] = fromTemplate(input.template, name, input.kind, base);
    return { variants: [fromT, ...withFacts([other], input.facts, false)] };
  }
  // A thank-you to a company that said no gets no boast.
  return { variants: withFacts(base, input.facts, !declined) };
}
