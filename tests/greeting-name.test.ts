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
    ["info@higgins.ca", "Info inbox"],
    ["engineering@acme.com", "Engineering inbox"],
    ["opportunities@acme.com", "Opportunities inbox"],
    ["sponsorship.team@acme.com", "Sponsorship Team inbox"],
    ["tor@acme.com", "Tor"],
    ["a@acme.com", "a"],
    ["jsmith2024@acme.com", "jsmith2024"],
    ["amazon-ir@amazon.com", "Amazon IR inbox"],
    ["hr@acme.com", "HR inbox"],
    ["communitypartnerships@stackadapt.com", "Communitypartnerships inbox"],
    ["memberservices@frankandoak.com", "Memberservices inbox"],
    ["responsibility@loblaw.ca", "Responsibility inbox"],
    ["corp@structube.com", "Corp inbox"],
    ["gtd.sponsorshipdonations@bmo.com", "Gtd Sponsorshipdonations inbox"],
    ["grant@acme.com", "Grant"],
    ["ross@brandcentral.com", "Ross"],
  ] as const)("names %s as %s", ([email, name]) => {
    expect(nameFromEmail(email)).toBe(name);
  });

  it("is null with no contact", () => {
    expect(greetingName(null)).toBeNull();
    expect(greetingName({ name: "  ", email: null })).toBeNull();
  });
});
