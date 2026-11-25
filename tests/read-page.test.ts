import { describe, expect, it } from "vitest";
import { readPage } from "@/lib/research/read-page";
import { FAST, fakeNet, html } from "./helpers/research";
import { LOGO_NAMES, LOGO_WALL_HTML, LOGO_WALL_URL } from "./helpers/scout";

// The shared page reader (lib/research/read-page.ts). Research briefs call it with no options and
// must read exactly what they always did; Prospect Scout turns on image alt text and link hosts.

const HOST = new URL(LOGO_WALL_URL).hostname;
const read = (pages: Parameters<typeof fakeNet>[0], options?: Parameters<typeof readPage>[5]) =>
  readPage(1, LOGO_WALL_URL, [HOST], null, { deps: fakeNet(pages).deps, limits: FAST }, options);

describe("readPage", () => {
  it("reads a page for a brief byte for byte as before: no alt lines, no link hosts", async () => {
    const page = await read({ [LOGO_WALL_URL]: html(LOGO_WALL_HTML) });
    expect(page.skipReason).toBeNull();
    expect(page.text).toBe(
      ["Sponsors | HackRiverbend", "Our Sponsors", "Gold Sponsors", "Thank you to Jane Doe for her support, and to Dr. Patel for judging.", "Want to sponsor? Write to [team inbox]."].join("\n"),
    );
    expect(page.inboxes).toEqual(["sponsor@hackriverbend.example"]);
    expect(page).not.toHaveProperty("linkHosts");
  });

  it("adds each logo's alt text on its own line and the linked hosts when Scout asks", async () => {
    const page = await read({ [LOGO_WALL_URL]: html(LOGO_WALL_HTML) }, { imageAlt: true, linkHosts: true });
    const lines = page.text!.split("\n");
    for (const name of LOGO_NAMES) expect(lines).toContain(name);
    expect(page.linkHosts).toEqual(expect.arrayContaining(["www.caterpillar.com", "www.duke-energy.com", "zebralabs.io"]));
    expect(page.linkHosts).toHaveLength(LOGO_NAMES.length);
    expect(page.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gives a plain text page no link hosts, and a skipped page none at all", async () => {
    const plain = await read({ [LOGO_WALL_URL]: { headers: { "content-type": "text/plain" }, chunks: ["Acme\nhttps://acme.com/"] } }, { linkHosts: true });
    expect(plain.text).toBe("Acme\nhttps://acme.com/");
    expect(plain.linkHosts).toEqual([]);
    const missing = await read({ [LOGO_WALL_URL]: { status: 404 } }, { imageAlt: true, linkHosts: true });
    expect(missing.text).toBeNull();
    expect(missing.skipReason).not.toBeNull();
    expect(missing).not.toHaveProperty("linkHosts");
  });
});
