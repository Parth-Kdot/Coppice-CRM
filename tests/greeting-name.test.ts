import { describe, expect, it } from "vitest";
import { greetingName } from "@/lib/placeholders";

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
  });

  it("is null with no contact", () => {
    expect(greetingName(null)).toBeNull();
    expect(greetingName({ name: "  ", email: null })).toBeNull();
  });
});
