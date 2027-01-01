import type { Stage } from "@/generated/prisma/enums";
import { literal } from "@/lib/board";
import { dbNow } from "@/lib/claims";
import { withTenant, type Tenant } from "@/lib/db";
import { isSampleCompany } from "@/lib/import-sample";
import { datesOf } from "@/lib/workspace-row";

// The command palette's company search. A read only: it finds active companies of the workspace
// whose name, website, industry or a contact's name, email or title contains the text, inside withTenant so
// row-level security applies. Several words may be spread over them: "dana ironwood" finds the Dana at
// Ironwood. The caller has already checked membership (app/(app)/[workspaceId]/search-actions.ts).
//
// Ranking happens in the database, before the limit, in up to five small queries that stop once
// 8 are found: names that start with the text, then names that contain it, then website or industry
// matches, then contacts, then words spread over several of these. (Taking the first 40 by name and ranking afterwards lost the best matches in a big
// workspace: "st" returned eight "Acme Health" rows matched on "Testing" and no "Stark ...".) Ties
// sort like people read numbers: "Stark 9" before "Stark 10".

export type FoundCompany = {
  id: string;
  name: string;
  stage: Stage;
  industry: string | null;
  // From the sample sheet.
  sample: boolean;
  // Which field matched, in words: "name", "website", "industry", or "contact" (a contact's name, email or title).
  matchedOn: "name" | "website" | "industry" | "contact";
  // The contact that matched, when it was one.
  contact: string | null;
  // Whole days the follow-up is overdue (negative when it is still ahead), counted from the
  // database clock like the queue rows, so a wrong browser clock can't change it. Null with no follow-up.
  days: number | null;
  // The follow-up date in words ("Nov 2"), or null when there is none.
  dueOn: string | null;
};

const LIMIT = 8;

export async function searchCompanies(tenant: Tenant, text: string): Promise<FoundCompany[]> {
  const needle = text.toLowerCase();
  const contains = { contains: literal(text), mode: "insensitive" } as const;
  const select = { id: true, name: true, stage: true, industry: true, website: true, notes: true, nextFollowUpAt: true } as const;
  const inContact = (c: typeof contains) => [{ name: c }, { email: c }, { title: c }];
  const words = [...new Set(needle.split(/\s+/))].slice(0, 6);
  const filters = words.map((w) => ({ contains: literal(w), mode: "insensitive" }) as const);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
  const found: FoundCompany[] = [];
  // Read before the transaction, the same clock the claim SQL and the queue use.
  const now = await dbNow();
  const { dayMaybeYear, daysBetween } = await datesOf(tenant.workspaceId);
  await withTenant(tenant, async (tx) => {
    const active = { workspaceId: tenant.workspaceId, archivedAt: null };
    const tiers = [
      { name: { startsWith: literal(text), mode: "insensitive" as const } },
      { name: contains },
      { NOT: { name: contains }, OR: [{ website: contains }, { industry: contains }] },
      { contacts: { some: { OR: inContact(contains) } } },
      ...(words.length > 1 ? [{ AND: filters.map((w) => ({ OR: [{ name: w }, { website: w }, { industry: w }, { contacts: { some: { OR: inContact(w) } } }] })) }] : []),
    ];
    // One query per tier, one at a time (never Promise.all inside withTenant), stopping once full.
    for (const tier of tiers) {
      if (found.length >= LIMIT) break;
      const rows = await tx.company.findMany({
        where: { ...active, ...tier, id: { notIn: found.map((f) => f.id) } },
        // The contact to name: the one the whole text found, or one that has any of the words.
        select: { ...select, contacts: { where: { OR: [contains, ...filters].flatMap(inContact) }, select: { name: true, email: true, title: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 20 } },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: LIMIT - found.length,
      });
      for (const row of rows.sort(byName)) {
        const has = (part: string, ...texts: (string | null)[]) => texts.some((t) => t?.toLowerCase().includes(part));
        // How many of the words typed a contact has, the whole text counting most.
        const score = (c: (typeof row.contacts)[number]) =>
          (has(needle, c.name, c.email, c.title) ? 100 : 0) + words.filter((w) => has(w, c.name, c.email, c.title)).length;
        const contact = [...row.contacts].sort((a, b) => score(b) - score(a))[0];
        const matchedOn: FoundCompany["matchedOn"] =
          has(needle, row.name) || words.every((w) => has(w, row.name)) ? "name" : has(needle, row.website) ? "website" : has(needle, row.industry) ? "industry" : contact ? "contact" : words.some((w) => has(w, row.industry)) ? "industry" : "website";
        found.push({
          id: row.id,
          name: row.name,
          stage: row.stage,
          industry: row.industry,
          sample: isSampleCompany(row),
          matchedOn,
          contact: matchedOn === "contact" ? contact.name : null,
          days: row.nextFollowUpAt ? daysBetween(row.nextFollowUpAt, now) : null,
          dueOn: row.nextFollowUpAt ? dayMaybeYear(row.nextFollowUpAt, now) : null,
        });
      }
    }
  });
  return found;
}
