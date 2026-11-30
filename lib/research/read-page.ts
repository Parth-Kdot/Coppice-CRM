import { createHash } from "node:crypto";
import { fetchResearchPage, type FetchDeps, type Limits } from "@/lib/research/fetch";
import { htmlToText, pageLinkHosts, tidy } from "@/lib/research/html";
import { injectionFlags, maskPage, pageHead, teamInboxes } from "@/lib/research/scan";
import type { SkipReason } from "@/lib/research/urls";

// One approved page, fetched and turned into the text an AI call is shown. Research briefs
// (lib/research/brief.ts) and Prospect Scout (lib/research/scout.ts) both read pages through here,
// so both mask the text the same way: the first 30,000 characters, emails and phone numbers
// masked, team inboxes marked, and text that tries to instruct an AI flagged.

export type PageRecord = {
  position: number;
  url: string;
  finalUrl: string | null;
  fetchedAt: Date | null;
  skipReason: SkipReason | null;
  sha256: string | null;
  text: string | null;
  injection: string[];
  inboxes: string[];
};

export type FetchOptions = { deps?: FetchDeps; limits?: Limits; robots?: Map<string, Promise<string | null | "unreachable">> };

// What Prospect Scout reads that a brief does not: each image's alt text on its own line (sponsor
// pages are mostly logo walls), and the hosts the page links to (to tell a company from a person).
export type ReadOptions = { imageAlt?: boolean; linkHosts?: boolean };

// With linkHosts, the record also carries the hosts the page links to. Never stored.
export type ReadRecord = PageRecord & { linkHosts?: string[] };

// The team inboxes found on a page, written as "[team inbox]" in the text the AI reads, so a
// passage about one isn't mistaken for one about a person's address (which reads "[email]").
export function markInboxes(head: string, inboxes: string[]): string {
  return inboxes.reduce((text, email) => text.replace(new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[team inbox]"), head);
}

export async function readPage(
  position: number,
  url: string,
  approvedHosts: string[],
  companySite: string | null,
  fetchOptions: FetchOptions,
  { imageAlt = false, linkHosts = false }: ReadOptions = {},
): Promise<ReadRecord> {
  const skipped = (reason: SkipReason): PageRecord => ({ position, url, finalUrl: null, fetchedAt: null, skipReason: reason, sha256: null, text: null, injection: [], inboxes: [] });
  const page = await fetchResearchPage(url, { approvedHosts, ...fetchOptions });
  if (!page.ok) return skipped(page.reason);
  const plain = page.contentType === "text/plain";
  const head = pageHead(plain ? tidy(page.body) : htmlToText(page.body, { imageAlt }));
  const sites = [new URL(page.finalUrl).hostname, ...(companySite ? [companySite] : [])];
  const inboxes = teamInboxes(head, sites);
  // What the AI is shown is also what is stored, to check its quotes against.
  const text = maskPage(markInboxes(head, inboxes));
  if (!text.trim()) return skipped("empty");
  const record: ReadRecord = {
    position,
    url,
    finalUrl: page.finalUrl,
    fetchedAt: new Date(),
    skipReason: null,
    sha256: createHash("sha256").update(text).digest("hex"),
    text,
    injection: injectionFlags(head),
    inboxes,
  };
  if (linkHosts) record.linkHosts = plain ? [] : pageLinkHosts(page.body);
  return record;
}
