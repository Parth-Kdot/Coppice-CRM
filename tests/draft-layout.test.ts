import { describe, expect, it } from "vitest";
import { layOut, nameCompany, namesCompany } from "@/lib/draft-layout";

const SIGN = "{{senderName}}\n{{orgName}}";

describe("layOut", () => {
  it("turns one run-on paragraph into an email", () => {
    expect(
      layOut("Hi {{firstName}}, I am reaching out from {{orgName}}. The club has 41 members across 3 subteams. Would you be open to reviewing our sponsorship packet? {{senderName}} {{orgName}}"),
    ).toBe(`Hi {{firstName}},\n\nI am reaching out from {{orgName}}. The club has 41 members across 3 subteams.\n\nWould you be open to reviewing our sponsorship packet?\n\n${SIGN}`);
  });

  it("leaves an email that is already laid out as it is", () => {
    const good = `Hi {{firstName}},\n\nWe build race cars.\n\nCould we talk?\n\nThanks,\n${SIGN}`;
    expect(layOut(good)).toBe(good);
  });

  it("puts a glued sign-off on its own lines", () => {
    expect(layOut("Hi {{firstName}},\nWe build cars. Thanks, {{senderName}}, {{orgName}}")).toBe(`Hi {{firstName}},\n\nWe build cars.\n\nThanks,\n${SIGN}`);
  });

  it("does not split after an abbreviation, and keeps a list together", () => {
    expect(layOut(`Hi {{firstName}},\n\nAcme Inc. has backed us.\n\n${SIGN}`)).toContain("Acme Inc. has backed us.");
    expect(layOut(`Hi {{firstName}},\n\nWe offer:\n- a logo\n- a visit\n\n${SIGN}`)).toContain("- a logo\n- a visit");
  });

  it("keeps every word, whatever comes in", () => {
    const words = (t: string) => t.match(/[\p{L}\p{N}{}']+/gu) ?? [];
    for (const text of [
      "{{firstName}}, a note. I'm {{senderName}} from {{orgName}}. We build things. Can we talk?",
      "Hi {{firstName}}! One. Two. Three. Four? Best, {{senderName}}\n{{orgName}}",
    ]) {
      for (const word of words(text)) expect(words(layOut(text)), word).toContain(word);
      expect(layOut(text)).toMatch(/\{\{senderName\}\}/);
    }
  });
});

describe("nameCompany", () => {
  const draft = { subject: "A question", body: `Hi {{firstName}},\n\nWe have 41 members.\n\n${SIGN}` };

  it("names the company in a first email that never did", () => {
    const named = nameCompany(draft, "Harbor Tool Works", "FIRST_TOUCH");
    expect(named.body).toContain("Hi {{firstName}},\n\nI'm writing to Harbor Tool Works on behalf of {{orgName}}.\n\nWe have 41 members.");
  });

  it("does not introduce the organization twice", () => {
    const opens = { ...draft, body: `Hi {{firstName}},\n\nI am reaching out from {{orgName}}. We have 41 members.\n\nWould you read our packet?\n\n${SIGN}` };
    expect(nameCompany(opens, "Harbor Tool Works", "FIRST_TOUCH").body).toBe(
      `Hi {{firstName}},\n\nI am reaching out from {{orgName}}. We have 41 members.\n\nWe'd like to talk with Harbor Tool Works about sponsoring us.\n\nWould you read our packet?\n\n${SIGN}`,
    );
  });

  it("puts it in a follow-up's subject instead", () => {
    const named = nameCompany(draft, "Harbor Tool Works", "FOLLOW_UP");
    expect(named.subject).toContain("Harbor Tool Works");
    expect(named.body).toBe(draft.body);
  });

  it("changes nothing when the company is already named", () => {
    const already = { ...draft, body: draft.body.replace("We have", "Harbor Tool Works could help. We have") };
    expect(nameCompany(already, "Harbor Tool Works", "FIRST_TOUCH")).toEqual(already);
    expect(namesCompany("we admire Harbor Tool Works", "Harbor Tool Works")).toBe(true);
  });
});
