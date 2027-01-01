import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEATURES, TRUST } from "@/components/landing/copy";
import { GUIDE } from "@/lib/copilot/guide";
import { READ_SCOPE, scopeLabel, scopeSummary, WRITE_SCOPE } from "@/lib/mcp/config";
import { MCP_LIMITS } from "@/lib/mcp/rate-limit";
import { READ_ONLY } from "@/lib/mcp/tools";

// The sentences people read about agents (the consent page, Settings, the README, the landing
// page and the product guide) describe the whole tool set, say where every change is listed, and
// follow the writing rules. These are plain text checks: no database.

// The two vendor names the project keeps out of the repository, built at run time so this file
// never spells them.
const vendorNames = new RegExp(
  [[67, 108, 97, 117, 100, 101], [65, 110, 116, 104, 114, 111, 112, 105, 99]].map((codes) => String.fromCharCode(...codes)).join("|"),
  "i",
);

const readme = readFileSync("README.md", "utf8");
// The words of a part of a page's source: the text between two markers, without tags or code.
const words = (path: string, from: string, to: string) => {
  const source = readFileSync(path, "utf8");
  const start = source.indexOf(from);
  expect(start, `${path} has ${from}`).toBeGreaterThan(-1);
  return source
    .slice(start, source.indexOf(to, start))
    .replace(/<[^>]*>/g, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\s+/g, " ");
};
// Settings: Agent access and activity, inside Connect your agents (the switch above it included).
const settingsSource = words("app/(app)/[workspaceId]/settings/page.tsx", '<div className="lg-agents-access">', '<div className="lg-set-more">');
const consentSource = words("app/(auth)/oauth/consent/page.tsx", 'className="lg-consent-note"', "</Disclosure>");
const agentsGuide = GUIDE.find((t) => t.id === "assistants")!.body.join(" ");
const agentsReadme = readme.slice(readme.indexOf("### Agents"), readme.indexOf("###", readme.indexOf("### Agents") + 5));
const featureCard = FEATURES.items.find((i) => i.icon === "assistants")!;
// The trust line about Coppice's own AI. It mentions agents in passing and leaves the details
// (where changes are listed, who sees the leaving lines) to the feature card above it.
const trustLine = TRUST.items.find((i) => i.title.startsWith("Coppice's AI never edits your data"))!.body;

const sentences: [string, string][] = [
  ["read scope label", scopeLabel(READ_SCOPE)!],
  ["write scope label", scopeLabel(WRITE_SCOPE)!],
  ["read-only message", READ_ONLY],
  ["guide topic", agentsGuide],
  ["README section", agentsReadme],
  ["landing feature card", `${featureCard.short} ${featureCard.detail}`],
  ["landing trust line", trustLine],
  ["Settings section", settingsSource],
  ["consent page", consentSource],
];

describe("what people are told about agents", () => {
  it.each(sentences)("%s follows the writing rules", (_name, text) => {
    expect(text).not.toMatch(/[—–→]|->/);
    expect(text).not.toMatch(/ \+ | = /);
    expect(text).not.toMatch(vendorNames);
    expect(text).not.toMatch(/it's not [^.]*, it's/i);
  });

  it("the scope labels name everything the tools do, and say deletes are left to the person", () => {
    const read = scopeLabel(READ_SCOPE)!;
    for (const word of ["companies", "contacts", "notes", "outreach", "claims", "queue", "members' names", "facts", "templates", "stats", "handoff"]) {
      expect(read, word).toContain(word);
    }
    const write = scopeLabel(WRITE_SCOPE)!;
    for (const word of ["companies and contacts", "claim and release", "log outreach", "follow-up dates", "stages", "duplicates", "import", "facts", "templates", "experiments", "handoff", "cannot delete contacts, facts or uploaded packets"]) {
      expect(write, word).toContain(word);
    }
  });

  it("says where every change is listed, in each place that describes what agents do", () => {
    for (const [name, text] of [
      ["consent page", consentSource],
      ["Settings section", settingsSource],
      ["README section", agentsReadme],
      ["landing feature card", featureCard.detail],
      ["guide topic", agentsGuide],
    ] as const) {
      expect(text, name).toMatch(/listed (below|in Settings|for the whole)/);
    }
    expect(settingsSource).toContain("Every member sees this list, with each agent&apos;s name.");
    expect(settingsSource).toContain("Only you see this list.");
    expect(readme).toContain("the list of what agents changed");
  });

  it("says the leaving marks show to owners only, in each place that says every change is listed for everyone", () => {
    for (const [name, text] of [
      ["write scope label", scopeLabel(WRITE_SCOPE)!],
      ["consent page", consentSource],
      ["Settings section", settingsSource],
      ["README section", agentsReadme],
      ["landing feature card", featureCard.detail],
      ["guide topic", agentsGuide],
    ] as const) {
      expect(text, name).toMatch(/lines about who is leaving show to owners only/i);
    }
    expect(settingsSource).toContain("Every member sees this list, with each agent&apos;s name. Lines about who is leaving show to owners only.");
  });

  it("says via agent only of claims, outreach and stage moves", () => {
    for (const [name, text] of sentences) {
      for (const sentence of text.split(/(?<=[.!?])\s+/).filter((s) => /via agent/i.test(s))) {
        expect(sentence, `${name}: ${sentence}`).toMatch(/claims|outreach|stage/i);
      }
    }
  });

  it("keeps what an agent cannot do true in Settings, the README and the guide", () => {
    for (const text of [settingsSource, agentsReadme]) {
      expect(text).toMatch(/cannot (change members|invite)/);
      expect(text).toMatch(/cannot\s+delete\s+contacts, facts or uploaded packets/);
    }
    expect(agentsGuide).toContain("It cannot delete contacts, facts or uploaded packets.");
    expect(agentsGuide).toContain("It cannot change members, roles, invitations, the claim window, the AI settings or the agents switch.");
    // The README names what really asks first.
    for (const word of ["verifying a fact", "starting or ending an experiment", "Committed or Declined", "importing a CSV", "publish the handoff", "releasing someone else's claim"]) {
      expect(agentsReadme, word).toContain(word);
    }
    expect(agentsGuide).toContain(`${MCP_LIMITS.read} reads and ${MCP_LIMITS.action} changes a minute`);
    expect(trustLine).toContain("Coppice's own AI");
  });

  it("says in each place that a value a change replaced can be read and put back for an hour", () => {
    expect(scopeLabel(WRITE_SCOPE)!).toContain("put back a value changed in the last hour");
    expect(scopeLabel(READ_SCOPE)!).toContain("the values a change replaced in the last hour");
    expect(agentsReadme).toContain("the values a change replaced in the last hour");
    expect(consentSource).toContain("the values a change replaced in the last hour");
    expect(settingsSource).toContain("the values a change replaced in the last hour");
  });

  it("the landing privacy item about previous versions is honest: Coppice's own AI never reads them, an agent can", () => {
    const item = TRUST.privacy.find((i) => i.title === "Previous versions last one hour")!;
    expect(item).toBeDefined();
    expect(item.body).not.toMatch(/not sent to an AI provider/);
    expect(item.body).toContain("Coppice's own AI never reads it");
    expect(item.body).toContain("An agent you connect can read it");
    expect(item.body).toContain("usually within minutes and otherwise by a daily cleanup");
    expect(item.body).toContain("Backups of the database can keep it for their retention period");
    expect(item.body).not.toMatch(/[—–→]|->| \+ | = /);
  });
});

describe("the consent page", () => {
  const source = readFileSync("app/(auth)/oauth/consent/page.tsx", "utf8");

  it("says each thing it asks for in one short line, with Allow right under them and the full text after", () => {
    const lines = scopeSummary(["openid", "profile", "email", "offline_access", READ_SCOPE, WRITE_SCOPE]);
    for (const line of lines) expect(line.split(" ").length, line).toBeLessThanOrEqual(24);
    expect(lines.join(" ")).toMatch(/contacts/);
    expect(lines.join(" ")).toMatch(/as you/);
    expect(source.indexOf("scopeSummary(scopes)")).toBeLessThan(source.indexOf("<ConsentButtons"));
    expect(source.indexOf("<ConsentButtons")).toBeLessThan(source.indexOf("scopeLabel(scope)"));
  });

  it("still names a permission it has no short line for", () => {
    expect(scopeSummary(["something:new"]).join(" ")).toContain("something:new");
  });

  it("says a read-only connection can't change anything, and only then", () => {
    expect(scopeSummary([READ_SCOPE])[0]).toMatch(/^Read your workspaces.*\. It can't change anything\.$/);
    expect(scopeSummary([READ_SCOPE, WRITE_SCOPE]).join(" ")).not.toContain("can't change anything");
  });
});
