import Papa from "papaparse";
import { CHANNEL_LABELS } from "@/lib/channels";
import { withTenant, type Tenant } from "@/lib/db";
import { STAGE_LABELS } from "@/lib/stages";
import { datesOf } from "@/lib/workspace-row";

// The owner's CSV downloads in Settings: every company, contact or outreach entry of the workspace,
// archived companies included. Read a page at a time, each in its own short withTenant, so a big
// workspace never holds a connection or the whole file in memory. A row saved while the file is being
// made may or may not be in it.

export const EXPORTS = ["companies", "contacts", "outreach"] as const;
export type ExportKind = (typeof EXPORTS)[number];

export const EXPORT_PAGE = 500;

// A moment as the day it was in the workspace's time zone, or an empty cell.
type DayOf = (value: Date | null) => string;

// A page of rows and the id to start the next one after. Sorted by id, which never changes, so a row
// can't be skipped or repeated when someone renames a company halfway.
type Page = { rows: string[][]; last: string | null };
const pageOf = <T extends { id: string }>(found: T[], row: (item: T) => string[]): Page => ({
  rows: found.map(row),
  last: found.length === EXPORT_PAGE ? found[found.length - 1].id : null,
});

const SHEETS: Record<ExportKind, { header: string[]; read: (tenant: Tenant, after: string | null, date: DayOf) => Promise<Page> }> = {
  companies: {
    header: ["Name", "Industry", "Website", "Stage", "Notes", "Claimed by", "Claim ends", "Next follow-up", "Last contacted", "Archived", "Added"],
    read: async (tenant, after, date) =>
      pageOf(
        await withTenant(tenant, (tx) =>
          tx.company.findMany({
            where: { workspaceId: tenant.workspaceId, ...(after && { id: { gt: after } }) },
            include: { claimedBy: { select: { name: true } } },
            orderBy: { id: "asc" },
            take: EXPORT_PAGE,
          }),
        ),
        (c) => [
          c.name,
          c.industry ?? "",
          c.website ?? "",
          STAGE_LABELS[c.stage],
          c.notes ?? "",
          c.claimedBy?.name ?? "",
          date(c.claimExpiresAt),
          date(c.nextFollowUpAt),
          date(c.lastContactedAt),
          date(c.archivedAt),
          date(c.createdAt),
        ],
      ),
  },
  contacts: {
    header: ["Company", "Name", "Title", "Email", "Added"],
    read: async (tenant, after, date) =>
      pageOf(
        await withTenant(tenant, (tx) =>
          tx.contact.findMany({
            where: { workspaceId: tenant.workspaceId, ...(after && { id: { gt: after } }) },
            include: { company: { select: { name: true } } },
            orderBy: { id: "asc" },
            take: EXPORT_PAGE,
          }),
        ),
        (c) => [c.company.name, c.name, c.title ?? "", c.email ?? "", date(c.createdAt)],
      ),
  },
  outreach: {
    header: ["Company", "Sent", "By", "Channel", "Template", "Got a reply", "Note", "Logged by an agent"],
    read: async (tenant, after, date) =>
      pageOf(
        await withTenant(tenant, (tx) =>
          tx.outreach.findMany({
            where: { workspaceId: tenant.workspaceId, ...(after && { id: { gt: after } }) },
            include: { company: { select: { name: true } }, sender: { select: { name: true } }, template: { select: { name: true } } },
            orderBy: { id: "asc" },
            take: EXPORT_PAGE,
          }),
        ),
        (o) => [
          o.company.name,
          date(o.sentAt),
          o.sender.name,
          CHANNEL_LABELS[o.channel],
          o.template?.name ?? "",
          o.gotReply ? "Yes" : "No",
          o.note ?? "",
          o.via === "ASSISTANT" ? "Yes" : "No",
        ],
      ),
  },
};

// Text typed by members can start with = + - or @, which a spreadsheet would run as a formula, so
// those cells get a leading apostrophe. The importer takes it off again (lib/csv.ts).
const csv = (rows: string[][]) => `${Papa.unparse(rows, { escapeFormulae: true })}\r\n`;

// The file as a stream of text, the header first. It starts with a byte order mark, so Excel reads
// accented names as UTF-8.
export function exportCsv(tenant: Tenant, kind: ExportKind): ReadableStream<Uint8Array> {
  const { header, read } = SHEETS[kind];
  const encode = new TextEncoder();
  let after: string | null = null;
  let date: DayOf | null = null;
  return new ReadableStream({
    async pull(controller) {
      if (!date) {
        const { dayString } = await datesOf(tenant.workspaceId);
        date = (value) => (value ? dayString(value) : "");
        controller.enqueue(encode.encode(`\uFEFF${csv([header])}`));
        return;
      }
      const page: Page = await read(tenant, after, date);
      if (page.rows.length > 0) controller.enqueue(encode.encode(csv(page.rows)));
      after = page.last;
      if (after === null) controller.close();
    },
  });
}
