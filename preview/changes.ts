// Everything that changed, one entry each, in the order the red tags number them. /changes, the red
// outlines and the walk through the pages all read this list. How to add to it: preview/README.md.

export type ChangeKind = "new" | "changed" | "behind the scenes";
// Which throwaway club shows an entry best (/preview-start).
export type Club = "busy" | "empty" | "samples" | "demo";
// Which company page to open for an entry on one: a company you hold (the default), a committed one, the
// half of a look-alike pair, or one with no follow-up date.
export type CompanyKind = "yours" | "closed" | "duplicate" | "undated";

export type Change = {
  id: string;
  area: string;
  // The page it is on, as a pattern: "/[workspaceId]/board". Null when it has no page.
  route: string | null;
  // What to outline. Any element that matches, now or later. Null for what can't be seen.
  selector: string | null;
  title: string;
  detail: string;
  kind: ChangeKind;
  // Added to the address when it is opened from a link: "?list=1".
  open?: string;
  company?: CompanyKind;
  club?: Club;
  // Pressed in order to show it. Only things that open something, never one that saves real work. The
  // word "sheet" chooses the practice sheet on the Import page.
  click?: string[];
  // Gets its own stop on the walk, which presses `click` by itself.
  walk?: true;
  // Also outlined on every other page of a club, when it turns up there: dialogs, short messages.
  everywhere?: true;
  // What to do when opening the page isn't enough, in words.
  reach?: string;
};

type Common = Partial<Omit<Change, "id" | "area" | "kind">>;
type Rest = Pick<Change, "title" | "detail"> & Common;

const HOME = "/[workspaceId]";
const COMPANY = "/[workspaceId]/companies/[companyId]";
const SETTINGS = "/[workspaceId]/settings";
const IMPORT = "/[workspaceId]/import";
const CAPSULE = "/[workspaceId]/capsule";
const ASK = "/[workspaceId]/ask";

// The entries of one area; `common` is what most of them share.
function area(name: string, common: Common, entries: ({ id: string; kind: ChangeKind } & Rest)[]): Change[] {
  return entries.map((e) => ({ route: null, selector: null, ...common, ...e, area: name }));
}


export const CHANGES: Change[] = [
  ...area("Your second round of notes", { route: IMPORT, club: "samples" }, [
    { id: "first-queue", kind: "changed", route: HOME, club: "empty", selector: ".lg-firstrun-pic", title: "A new club's first page (your note 1)", detail: "The layout you picked: steps stay on the left, and a sample queue fills the empty side. Phones and narrow windows show the steps alone.", click: [".lg-tour-welcome .lg-tour-quiet"] },
    { id: "draft-eg", kind: "changed", route: COMPANY, club: "demo", selector: ".lg-draftnote", title: "“e.g.” in the box (your note 2)", detail: "Every text box with sample text now starts it with “e.g.”: this one, facts, websites, invites, Ask and Ask past boards.", click: [".lg-tour-welcome .lg-tour-quiet"] },
    { id: "facts-eg", kind: "changed", route: "/[workspaceId]/facts", club: "busy", selector: "#facts-new", title: "“e.g.” here too (your note 2)", detail: "The sample fact reads as a sample.", click: [".lg-factadd .lg-disc-summary"] },
    { id: "imp-stand", kind: "changed", selector: "#imp-stage-set", title: "Where does each company stand? (your note 3)", detail: "Replaces “What does each status mean?”. Coppice says where it put everyone and asks only about answers it couldn't place. The full list is under “Something's wrong? Change it”.", click: ["sheet"], walk: true },
    { id: "ask-picture", kind: "changed", route: ASK, selector: ".lg-blank-preview", title: "Sharper picture (your note 4)", detail: "Drawn in the page as a chat, so it is crisp on any screen and nothing is cut off. It was a shrunken screenshot." },
    { id: "cap-picture", kind: "changed", route: CAPSULE, club: "empty", selector: ".lg-blank-preview", title: "Same fix on the empty Time Capsule (your note 4)", detail: "The story cards are drawn by the same code as the real ones, in place of three small screenshots.", click: [".lg-tour-welcome .lg-tour-quiet"] },
    { id: "set-agents", kind: "changed", route: SETTINGS, club: "busy", selector: "#mcp", title: "AI company line removed (your note 5)", detail: "Also gone from turning agents on, turning AI on, allowing an agent, drafts, packet upload, Smart import and the landing page. The Privacy page still covers it." },
    { id: "queue-owner", kind: "changed", route: HOME, club: "busy", selector: "#needs-owner", title: "Needs an owner comes first", detail: "These companies replied and nobody has them, so they sit above Up for grabs." },
  ]),
];
