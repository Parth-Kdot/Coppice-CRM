import { z } from "zod";

// The sample sheet: ten made-up companies anyone can run through the normal import, so a new
// workspace (or a demo visitor, who has no file to hand) sees the whole flow: the columns, the
// review, the import and the board. Every name is invented and every address is on example.com,
// which can never receive mail. Each row's notes say it is a sample, so it reads as one on the
// board and on its page, and "Remove the sample companies" (app/(app)/[workspaceId]/import/actions.ts)
// finds them again by name and that note.
//
// One row, Otterbrook Hardware Co, has the same name as a company in the demo workspace, so in the
// demo the review shows how a possible duplicate is caught. In a new workspace all ten are new.

export const SAMPLE_FILE_NAME = "coppice-sample-sponsors.csv";
export const SAMPLE_NOTE = "Sample company, made up for trying Coppice.";

type SampleRow = { name: string; industry: string; site: string; note: string; contact: string; email: string };

const ROWS: SampleRow[] = [
  { name: "Harborline Tools", industry: "Hand tools", site: "harborline", note: "Gave the robotics club a tool kit two years ago.", contact: "Mara Okafor", email: "mara.okafor" },
  { name: "Kestrel Battery Labs", industry: "Battery cells", site: "kestrelbattery", note: "Runs a student design award in the spring.", contact: "Theo Lindqvist", email: "theo.lindqvist" },
  { name: "Pinecrest Credit Union", industry: "Banking", site: "pinecrestcu", note: "Funds local student groups each fall.", contact: "Ruth Calder", email: "ruth.calder" },
  { name: "Tidewater Composites", industry: "Composite materials", site: "tidewatercomposites", note: "Could donate carbon fiber offcuts.", contact: "", email: "" },
  { name: "Ember & Oak Coffee", industry: "Cafe", site: "emberandoak", note: "Near campus. Ask about a gift card prize.", contact: "Jules Abernathy", email: "jules" },
  { name: "Northgate Machining", industry: "Precision machining", site: "northgatemachining", note: "Hires interns from the engineering school.", contact: "Sam Varga", email: "s.varga" },
  { name: "Brightwater Media", industry: "Video production", site: "brightwatermedia", note: "Might film a race day in exchange for a logo.", contact: "", email: "" },
  { name: "Copperfield Wiring", industry: "Wire harnesses", site: "copperfieldwiring", note: "Sponsors two other student teams.", contact: "Dev Raman", email: "dev.raman" },
  { name: "Lakeshore Print Shop", industry: "Printing", site: "lakeshoreprint", note: "Printed the club's banners at cost last year.", contact: "Ana Pruitt", email: "ana" },
  { name: "Otterbrook Hardware Co", industry: "Hardware store", site: "otterbrook", note: "Local store, owner is an alum.", contact: "Gus Whitcomb", email: "gus.whitcomb" },
];

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export const SAMPLE_NAMES: readonly string[] = ROWS.map((r) => r.name);
export const SAMPLE_COUNT = ROWS.length;

// The sheet as a spreadsheet export would give it: the template's columns, with a header row.
export const SAMPLE_CSV = [
  ["Company", "Industry", "Website", "Notes", "Contact name", "Contact email"],
  ...ROWS.map((r) => [r.name, r.industry, `${r.site}.example.com`, `${SAMPLE_NOTE} ${r.note}`, r.contact, r.email ? `${r.email}@${r.site}.example.com` : ""]),
]
  .map((row) => row.map(cell).join(","))
  .join("\n")
  .concat("\n");

// The importer's actions take "sample=1" to read this sheet instead of an uploaded file.
export const sampleFlagSchema = z.literal("1").nullable().catch(null);
