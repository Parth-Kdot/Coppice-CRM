import Papa from "papaparse";
import type { Prisma } from "@/generated/prisma/client";
import { CHANNEL_LABELS } from "@/lib/channels";
import { FORMULA_START } from "@/lib/csv-file";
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

// One file: its header, how to read the page of rows after a given one, and how a row is written.
// Sorted the way a person would look something up (by name, outreach by date) with the id last, and
// each page starts after the values of the last row of the page before, so a company renamed halfway
// can at worst move itself, never skip or repeat the others.
type Sheet = { header: string[]; page: (tenant: Tenant, after: unknown, date: DayOf) => Promise<{ rows: string[][]; last: unknown }> };
function sheet<T>(header: string[], read: (tx: Prisma.TransactionClient, workspaceId: string, after: T | null) => Promise<T[]>, row: (item: T, date: DayOf) => string[]): Sheet {
  return {
    header,
    page: async (tenant, after, date) => {
      const found = await withTenant(tenant, (tx) => read(tx, tenant.workspaceId, after as T | null));
      return { rows: found.map((item) => row(item, date)), last: found.length === EXPORT_PAGE ? found[found.length - 1] : null };
    },
  };
}

const COMPANY = { claimedBy: { select: { name: true } } } as const satisfies Prisma.CompanyInclude;
const CONTACT = { company: { select: { name: true } } } as const satisfies Prisma.ContactInclude;
const OUTREACH = { company: { select: { name: true } }, sender: { select: { name: true } }, template: { select: { name: true } } } as const satisfies Prisma.OutreachInclude;

const SHEETS: Record<ExportKind, Sheet> = {
  companies: sheet<Prisma.CompanyGetPayload<{ include: typeof COMPANY }>>(
    ["Name", "Industry", "Website", "Stage", "Notes", "Claimed by", "Claim ends", "Next follow-up", "Last contacted", "Archived", "Added"],
    (tx, workspaceId, after) =>
      tx.company.findMany({
        where: { workspaceId, ...(after && { OR: [{ name: { gt: after.name } }, { name: after.name, id: { gt: after.id } }] }) },
        include: COMPANY,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: EXPORT_PAGE,
      }),
    (c, date) => [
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
  // By company, then by contact; the company's id keeps two companies of one name apart.
  contacts: sheet<Prisma.ContactGetPayload<{ include: typeof CONTACT }>>(
    ["Company", "Name", "Title", "Email", "Added"],
    (tx, workspaceId, after) =>
      tx.contact.findMany({
        where: {
          workspaceId,
          ...(after && {
            OR: [
              { company: { name: { gt: after.company.name } } },
              { company: { name: after.company.name }, companyId: { gt: after.companyId } },
              { companyId: after.companyId, name: { gt: after.name } },
              { companyId: after.companyId, name: after.name, id: { gt: after.id } },
            ],
          }),
        },
        include: CONTACT,
        orderBy: [{ company: { name: "asc" } }, { companyId: "asc" }, { name: "asc" }, { id: "asc" }],
        take: EXPORT_PAGE,
      }),
    (c, date) => [c.company.name, c.name, c.title ?? "", c.email ?? "", date(c.createdAt)],
  ),
  outreach: sheet<Prisma.OutreachGetPayload<{ include: typeof OUTREACH }>>(
    ["Company", "Sent", "By", "Channel", "Template", "Got a reply", "Note", "Logged by an agent"],
    (tx, workspaceId, after) =>
      tx.outreach.findMany({
        where: { workspaceId, ...(after && { OR: [{ sentAt: { gt: after.sentAt } }, { sentAt: after.sentAt, id: { gt: after.id } }] }) },
        include: OUTREACH,
        orderBy: [{ sentAt: "asc" }, { id: "asc" }],
        take: EXPORT_PAGE,
      }),
    (o, date) => [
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
};

// Text typed by members can start with = + - or @, which a spreadsheet would run as a formula, so
// those cells get a leading apostrophe. The importer takes it off again (lib/csv.ts).
const csv = (rows: string[][]) => `${Papa.unparse(rows, { escapeFormulae: FORMULA_START })}\r\n`;

// The file as a stream of text, the header first. It starts with a byte order mark, so Excel reads
// accented names as UTF-8.
export function exportCsv(tenant: Tenant, kind: ExportKind): ReadableStream<Uint8Array> {
  const { header, page } = SHEETS[kind];
  const encode = new TextEncoder();
  let after: unknown = null;
  let date: DayOf | null = null;
  return new ReadableStream({
    async pull(controller) {
      if (!date) {
        const { dayString } = await datesOf(tenant.workspaceId);
        date = (value) => (value ? dayString(value) : "");
        controller.enqueue(encode.encode(`\uFEFF${csv([header])}`));
        return;
      }
      const { rows, last } = await page(tenant, after, date);
      if (rows.length > 0) controller.enqueue(encode.encode(csv(rows)));
      after = last;
      if (after === null) controller.close();
    },
  });
}
