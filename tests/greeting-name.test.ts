import { describe, expect, it } from "vitest";
import { greetingName, nameFromEmail } from "@/lib/placeholders";

describe("greetingName", () => {
  it("keeps a real first name, even when it matches the mailbox", () => {
    expect(greetingName({ name: "Hank Scorpio", email: "hank@globex.com" })).toBe("Hank");
    expect(greetingName({ name: "Jen Park", email: null })).toBe("Jen");
  });

  it("drops a stand-in named from the email, an address, or a shared-inbox word", () => {
    expect(greetingName({ name: "mail", email: "mail@compositescanada.com" })).toBeNull();
    expect(greetingName({ name: "jared.wall", email: "jared.wall@acme.com" })).toBeNull();
    expect(greetingName({ name: "info@higgins.ca", email: null })).toBeNull();
    expect(greetingName({ name: "Info", email: "info@higgins.ca" })).toBeNull();
    expect(greetingName({ name: "Sponsorships Team", email: null })).toBeNull();
    expect(greetingName({ name: "Engineering inbox", email: "engineering@acme.com" })).toBeNull();
    expect(greetingName({ name: "Opportunities inbox", email: "opportunities@acme.com" })).toBeNull();
  });

  it("greets a person whose name was read from their address", () => {
    expect(greetingName({ name: "Tanya Stuart", email: "tanya.stuart@acme.com" })).toBe("Tanya");
  });
});

describe("nameFromEmail", () => {
  it.for([
    ["tanya.stuart@acme.com", "Tanya Stuart"],
    ["jared_wall@acme.com", "Jared Wall"],
    ["maria-lopez@acme.com", "Maria Lopez"],
    ["info@higgins.ca", "info@higgins.ca"],
    ["engineering@acme.com", "engineering@acme.com"],
    ["opportunities@acme.com", "opportunities@acme.com"],
    ["sponsorship.team@acme.com", "sponsorship.team@acme.com"],
    ["tor@acme.com", "tor@acme.com"],
    ["twoolsey@acme.com", "twoolsey@acme.com"],
    ["tifluidsystems@ti.com", "tifluidsystems@ti.com"],
    ["a@acme.com", "a@acme.com"],
    ["jsmith2024@acme.com", "jsmith2024@acme.com"],
    ["amazon-ir@amazon.com", "amazon-ir@amazon.com"],
    ["amd.foundation@amd.com", "amd.foundation@amd.com"],
    ["hr@acme.com", "hr@acme.com"],
    ["communitypartnerships@stackadapt.com", "communitypartnerships@stackadapt.com"],
    ["gtd.sponsorshipdonations@bmo.com", "gtd.sponsorshipdonations@bmo.com"],
    ["anne.marie.roy@acme.com", "anne.marie.roy@acme.com"],
    ["grant@acme.com", "grant@acme.com"],
  ] as const)("names %s as %s", ([email, name]) => {
    expect(nameFromEmail(email)).toBe(name);
  });

  it("is null with no contact", () => {
    expect(greetingName(null)).toBeNull();
    expect(greetingName({ name: "  ", email: null })).toBeNull();
  });
});
