import { describe, expect, it } from "vitest";
import { emailDomainTypo } from "@/lib/duplicates";

describe("emailDomainTypo", () => {
  it("flags a domain a letter or two off the company's website", () => {
    expect(emailDomainTypo("jo@flosonicsedical.com", "flosonicsmedical.com")).toBe("flosonicsmedical.com");
    expect(emailDomainTypo("jo@acmee.com", "https://www.acme.com")).toBe("acme.com");
    // Too short to judge: a one-letter change makes another real domain.
    expect(emailDomainTypo("jo@abc.io", "abd.io")).toBeNull();
  });

  it("leaves matching, sub-domain, free-mail and unrelated addresses alone", () => {
    expect(emailDomainTypo("jo@flosonicsmedical.com", "flosonicsmedical.com")).toBeNull();
    expect(emailDomainTypo("jo@mail.flosonicsmedical.com", "flosonicsmedical.com")).toBeNull();
    expect(emailDomainTypo("jo@gmail.com", "flosonicsmedical.com")).toBeNull();
    expect(emailDomainTypo("jo@globex.com", null)).toBeNull();
    expect(emailDomainTypo(null, "globex.com")).toBeNull();
  });
});
