// Made-up sponsors for the public try-it workspace (lib/demo/create.ts): one board year of a student
// electric racing club's outreach, plus a little of the year before for the sponsors it renews.
// Every company, person and address is invented, and every website and email uses a subdomain of
// example.com, which can never receive mail.
//
// Dates are written as plain days in the list's own calendar, where 2026-12-06 is "today"
// (ANCHOR_DAY in create.ts); create.ts moves them all so that day lands on the visitor's today.
import type { Channel, Stage } from "@/generated/prisma/enums";

// Who did something: the visitor (T, Taylor), or one of the two teammates (R, Riley; J, Jordan).
export const DEMO_PEOPLE = ["T", "R", "J"] as const;
export type DemoPerson = (typeof DEMO_PEOPLE)[number];

// The workspace's templates, by key. The order is the order they are created in.
export const DEMO_TEMPLATES = {
  first: {
    name: "First touch",
    createdOn: "2025-09-01",
    body: "Hi {{firstName}},\n\nI'm on the sponsorship team at {{orgName}}. We design, build and race a single-seat electric car, and we'd love to talk about a partnership this season.\n\nCould I send over our sponsorship packet?\n\n{{senderName}}\n{{orgName}}",
  },
  follow: {
    name: "Follow-up",
    createdOn: "2025-09-01",
    body: "Hi {{firstName}},\n\nFollowing up on my note about sponsoring {{orgName}}. Happy to share the race schedule or set up a 15-minute call, whichever is easier.\n\n{{senderName}}\n{{orgName}}",
  },
  thanks: {
    name: "Career fair thank-you",
    createdOn: "2025-09-20",
    body: "Hi {{firstName}},\n\nThanks for stopping by the {{orgName}} table at the career fair. It was great to talk about the car and your team.\n\nAs promised, I can send our sponsorship packet and a few photos from the last race. Would a short call next week work?\n\n{{senderName}}\n{{orgName}}",
  },
  renew: {
    name: "Renewal for last year's sponsors",
    createdOn: "2026-07-20",
    body: "Hi {{firstName}},\n\nThank you again for backing {{orgName}} last season. Your support is on the car in every race photo.\n\nWe're planning this season's build now and would love to have you with us again. Could we set up a quick call to talk about renewing?\n\n{{senderName}}\n{{orgName}}",
  },
} as const;
export type DemoTemplateKey = keyof typeof DEMO_TEMPLATES;

// What a touch was, as written in the list: which channel it went out on and which template it used.
const KINDS = {
  first: { channel: "EMAIL", template: "first" },
  follow: { channel: "EMAIL", template: "follow" },
  thanks: { channel: "EMAIL", template: "thanks" },
  renew: { channel: "EMAIL", template: "renew" },
  email: { channel: "EMAIL", template: null },
  li: { channel: "LINKEDIN", template: null },
  fair: { channel: "IN_PERSON", template: null },
  visit: { channel: "IN_PERSON", template: null },
  call: { channel: "OTHER", template: null },
} as const satisfies Record<string, { channel: Channel; template: DemoTemplateKey | null }>;

export type DemoTouch = {
  day: string;
  by: DemoPerson;
  channel: Channel;
  template: DemoTemplateKey | null;
  // This touch is the one that got a reply.
  reply: boolean;
  // Hours from the touch to the company's move to Replied, when the list says so.
  replyHours: number | null;
  note: string | null;
};

// "2026-09-24 T thanks* | Note" or "2026-09-24 T thanks*3 | Note": day, who, kind, a star when the
// touch got a reply (with the hours it took, optionally), then the note.
function touch(line: string): DemoTouch {
  const [head, ...rest] = line.split(" | ");
  const match = /^(\d{4}-\d{2}-\d{2}) ([TRJ]) ([a-z]+)(\*(\d+)?)?$/.exec(head.trim());
  if (!match || !(match[3] in KINDS)) throw new Error(`Demo touch not understood: ${line}`);
  const kind = KINDS[match[3] as keyof typeof KINDS];
  return {
    day: match[1],
    by: match[2] as DemoPerson,
    channel: kind.channel,
    template: kind.template,
    reply: match[4] !== undefined,
    replyHours: match[5] ? Number(match[5]) : null,
    note: rest.length ? rest.join(" | ").trim() : null,
  };
}

type Spec = {
  name: string;
  // The site's subdomain: "voltline" is https://voltline.example.com. Contacts' emails use it too.
  site: string;
  industry: string;
  // "Name, Title".
  contacts: string[];
  stage: Stage;
  // Who works it. With `claim`, they hold it when the copy is made.
  owner: DemoPerson;
  claim?: boolean;
  // Dollar figure asked for (0 for in-kind only or none).
  ask: number;
  followUp?: string;
  notes: string;
  touches?: string[];
  // When it moved to In conversation, and to Committed or Declined.
  talks?: string;
  closed?: string;
  // Last board year: its touches and the day it committed.
  lastYear?: { touches: string[]; committed: string };
};

export type DemoSponsor = Omit<Spec, "contacts" | "touches" | "lastYear" | "site" | "claim"> & {
  website: string;
  claim: boolean;
  contacts: { name: string; title: string; email: string }[];
  touches: DemoTouch[];
  lastYear: { touches: DemoTouch[]; committed: string } | null;
};

const emailOf = (name: string, site: string) =>
  `${name
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .trim()
    .split(/\s+/)
    .join(".")}@${site}.example.com`;

function sponsor(spec: Spec): DemoSponsor {
  const { site, contacts, touches, lastYear, claim, ...rest } = spec;
  return {
    ...rest,
    website: `${site}.example.com`,
    claim: claim ?? false,
    contacts: contacts.map((c) => {
      const [name, title] = c.split(", ");
      return { name, title, email: emailOf(name, site) };
    }),
    touches: (touches ?? []).map(touch),
    lastYear: lastYear ? { touches: lastYear.touches.map(touch), committed: lastYear.committed } : null,
  };
}

// The club's verified facts, the ones drafts may draw on.
export const DEMO_FACTS = [
  "The team designs, builds and races a single-seat electric car.",
  "The club has 34 student members from mechanical, electrical and computer engineering.",
  "Sponsor tiers are Supporter at $500, Partner at $1,500 and Title at $5,000.",
  "Title sponsors get their logo on both side pods and on the team trailer.",
  "Partners at $1,500 and above receive a resume book of club members.",
  "The car races in three electric endurance events each spring.",
];

// Career fair days in the list: the fall engineering career fair (2026-09-23), Industry Night
// (2026-10-21), and last year's fair (2025-09-24).
const SPECS: Spec[] = [
  // ----- Committed -----
  {
    name: "Carbonridge Composites",
    site: "carbonridge",
    industry: "Carbon fiber composites",
    contacts: ["Priya Nair, Marketing Manager", "Leo Brandt, Plant Engineer"],
    stage: "COMMITTED",
    owner: "R",
    ask: 1500,
    notes:
      "In-kind sponsor two seasons running: carbon fiber prepreg sheets for the chassis and nose cone, worth about $1,500. Priya prefers email and wants photos of the car for their newsletter. Logo goes on the nose cone.",
    lastYear: {
      touches: ["2025-09-24 R fair | Met Priya at last fall's career fair", "2025-09-25 R thanks* | Priya replied asking what sheet sizes we need"],
      committed: "2025-10-15",
    },
    touches: [
      "2026-07-28 R renew* | Renewal sent with last season's race photos. Priya said yes in principle",
      "2026-08-12 R email | Sent the sheet list: 12 sheets of 600 by 900 mm",
      "2026-09-02 R call | Call with Leo about cure temperatures. They ship by Sep 20",
    ],
    closed: "2026-09-03",
  },
  {
    name: "Tallgrass Power Cooperative",
    site: "tallgrasspower",
    industry: "Electric utility",
    contacts: ["Tom Becker, Community Programs Manager"],
    stage: "COMMITTED",
    owner: "J",
    ask: 5000,
    notes:
      "Title sponsor. Committed $5,000 cash for this season, same as last. Wants the co-op logo on both side pods and the car at their safety day in April. Tom asks for one email a month at most.",
    lastYear: { touches: ["2025-10-06 J first | Cold email to Tom", "2025-10-20 J follow* | Tom replied asking for the title tier details"], committed: "2025-11-12" },
    touches: [
      "2026-08-04 J renew* | Renewal with last season's results. Tom asked for the updated packet",
      "2026-08-18 J email | Sent the updated packet and invoice details",
      "2026-09-15 J visit | Met Tom at their office. He signed off on $5,000",
    ],
    closed: "2026-09-15",
  },
  {
    name: "Axisflow Simulation",
    site: "axisflow",
    industry: "Simulation software",
    contacts: ["Leah Morgan, Academic Program Manager"],
    stage: "COMMITTED",
    owner: "J",
    ask: 0,
    notes:
      "In-kind: 10 seats of CFD and FEA software for the season, renewed each August. Leah wants a short case study on the aero package by May. Prefers email, copy the academic program inbox.",
    touches: [
      "2026-09-23 J fair | Met Leah at the career fair booth. She asked about our aero goals",
      "2026-09-24 J thanks* | Thank-you note with the aero goals. Leah replied the next day",
      "2026-10-02 J call | Call about license count. 10 seats approved",
    ],
    talks: "2026-10-01",
    closed: "2026-10-09",
  },
  {
    name: "Fernhollow Credit Union",
    site: "fernhollowcu",
    industry: "Credit union",
    contacts: ["Owen Clarke, Marketing Coordinator", "Maya Lindqvist, Community Relations"],
    stage: "COMMITTED",
    owner: "T",
    ask: 2000,
    notes:
      "Committed $2,000 cash for this season. Likes stories about students giving back and wants a photo with the car at their branch open house. Owen prefers afternoon calls, and email for anything with numbers.",
    touches: [
      "2026-08-19 T first* | First email. Owen replied asking for our budget breakdown",
      "2026-09-02 T email | Sent the budget breakdown and sponsor tiers",
      "2026-09-29 T call | Call with Owen and Maya. They will take the $2,000 tier",
      "2026-10-07 T email | Sent the invoice and logo specs",
    ],
    talks: "2026-09-01",
    closed: "2026-10-06",
  },
  {
    name: "Mapleforge Machining",
    site: "mapleforge",
    industry: "CNC machining",
    contacts: ["Raul Mendoza, Shop Manager", "Hannah Price, HR Generalist"],
    stage: "COMMITTED",
    owner: "J",
    ask: 3000,
    notes:
      "In-kind: machining for the front uprights and hubs, worth about $3,000. Raul needs final CAD by Nov 1 to fit their schedule. Hannah wants resumes from mechanical majors.",
    touches: [
      "2026-09-23 J fair | Talked with Raul and Hannah at the fair about machining",
      "2026-09-25 J thanks* | Thank-you with upright drawings. Raul replied with lead times",
      "2026-10-14 J visit | Shop tour. They agreed to machine the uprights and hubs",
      "2026-10-30 J email | Sent final CAD ahead of the Nov 1 deadline",
    ],
    talks: "2026-10-03",
    closed: "2026-10-16",
  },
  {
    name: "Quillon Circuits",
    site: "quilloncircuits",
    industry: "PCB fabrication",
    contacts: ["Grace Kim, Sales Engineer"],
    stage: "COMMITTED",
    owner: "T",
    ask: 800,
    notes:
      "In-kind: two free PCB runs for the battery management board, worth about $800. Grace wants the gerbers as one zip and a mention on our site. Turnaround is 10 business days.",
    touches: [
      "2026-09-23 T fair | Met Grace at the fair. She offered free board runs",
      "2026-09-24 T thanks* | Thank-you note. Grace replied with the order form",
      "2026-10-06 T email | Sent the BMS gerbers for the first run",
    ],
    talks: "2026-10-05",
    closed: "2026-10-08",
  },
  {
    name: "Ostrander Logistics",
    site: "ostranderlogistics",
    industry: "Freight and shipping",
    contacts: ["Ben Hart, Operations Lead"],
    stage: "COMMITTED",
    owner: "R",
    ask: 1200,
    notes:
      "Covers trailer transport to the spring race and back, worth about $1,200. Ben needs the race dates and trailer size by February. Short emails work best.",
    touches: [
      "2026-08-25 R first | First email about transport",
      "2026-09-08 R follow* | Follow-up. Ben replied that they have a trailer free in spring",
      "2026-10-13 R call | Confirmed transport for the spring race",
    ],
    talks: "2026-09-16",
    closed: "2026-10-20",
  },
  {
    name: "Copperkettle Diner",
    site: "copperkettle",
    industry: "Restaurant",
    contacts: ["Rosa Delgado, Owner"],
    stage: "COMMITTED",
    owner: "R",
    ask: 500,
    notes:
      "Local sponsor for three seasons. Committed $500 plus a team dinner after the race. Rosa prefers that we stop by in person on weekday afternoons. Logo on the rear wing.",
    lastYear: { touches: ["2025-11-04 R visit* | Stopped by the diner. Rosa agreed on the spot"], committed: "2025-11-06" },
    touches: [
      "2026-10-27 R renew* | Renewal note with a photo of last year's team dinner",
      "2026-11-03 R visit | Stopped by. Rosa confirmed $500 and the team dinner",
    ],
    closed: "2026-11-03",
  },

  // ----- In conversation -----
  {
    name: "Brightcell Batteries",
    site: "brightcell",
    industry: "Battery cells",
    contacts: ["Marcus Lee, Campus Recruiter", "Ingrid Solberg, Battery Applications Engineer"],
    stage: "IN_CONVERSATION",
    owner: "T",
    claim: true,
    ask: 5000,
    followUp: "2026-12-04",
    notes:
      "Biggest open ask: $5,000, or cells at cost for the new pack. Marcus wants a pack design review with Ingrid first. The recruiting tie-in matters to them: they want resumes from the electrical team.",
    touches: [
      "2026-08-20 T first | Cold email to Marcus, no reply",
      "2026-09-23 T fair | Met Marcus at the fair. He remembered the email",
      "2026-09-24 T thanks* | Thank-you note. Marcus asked for the deck and race schedule",
      "2026-10-15 T call | Design review call with Ingrid. She wants cell temperature data",
      "2026-11-18 T email | Sent temperature logs from the bench test. Waiting on Marcus for the budget answer",
    ],
    talks: "2026-10-02",
  },
  {
    name: "Halvorsen Robotics",
    site: "halvorsenrobotics",
    industry: "Industrial automation",
    contacts: ["Aisha Rahman, HR Partner"],
    stage: "IN_CONVERSATION",
    owner: "R",
    claim: true,
    ask: 4000,
    followUp: "2026-12-10",
    notes:
      "Recruits mechanical and electrical majors. Ask is $4,000 for the drivetrain. Aisha needs a one-page summary for her director by mid December. Prefers Tuesday or Thursday calls.",
    touches: [
      "2026-08-21 R first | Cold email, no reply",
      "2026-09-23 R fair | Met Aisha at the fair",
      "2026-09-25 R thanks* | Thank-you note. Aisha asked about recruiting events",
      "2026-10-08 R call | Call with Aisha. She will pitch it to her director",
      "2026-11-24 R email | Sent a draft of the one-page summary",      "2026-12-03 R email | Sent the final one-page summary for the director",
    ],
    talks: "2026-10-08",
  },
  {
    name: "Ironpine Tire Supply",
    site: "ironpinetire",
    industry: "Tires and wheels",
    contacts: ["Chris Young, Owner"],
    stage: "IN_CONVERSATION",
    owner: "J",
    claim: true,
    ask: 700,
    followUp: "2026-12-02",
    notes: "Offering 30% off race tires and wheel bearings, maybe a free set. Chris is at the shop in the mornings and prefers a call. Needs tire sizes and quantities.",
    touches: [
      "2026-09-01 J first | First email",
      "2026-09-15 J follow* | Follow-up. Chris replied and offered a discount",
      "2026-10-29 J call | Talked through sizes. He may give one set free",
      "2026-11-17 J email | Sent tire sizes and quantities",      "2026-12-01 J call | Called Chris about the free set. He is checking stock",
    ],
    talks: "2026-09-29",
  },
  {
    name: "Sablewing Aerospace",
    site: "sablewing",
    industry: "Aerospace",
    contacts: ["Nadia Petrova, University Programs Lead", "Victor Huang, Composites Engineer"],
    stage: "IN_CONVERSATION",
    owner: "T",
    claim: true,
    ask: 3000,
    followUp: "2026-12-09",
    notes:
      "Ask $3,000. Interested because our composites work matches their hiring needs. Nadia wants a lunch talk by our team for their interns in January. Victor can review the monocoque layup.",
    touches: [
      "2026-08-24 T first | Cold email, no reply",
      "2026-09-08 T follow | Follow-up, no reply",
      "2026-10-21 T fair | Met Nadia and Victor at Industry Night",
      "2026-10-22 T thanks* | Thank-you note. Nadia replied about an intern lunch talk",
      "2026-11-12 T call | Call with Nadia about the lunch talk and the $3,000 ask",
      "2026-11-30 T email | Sent proposed January dates for the lunch talk",
    ],
    talks: "2026-11-05",
  },
  {
    name: "Greyfield Insurance Group",
    site: "greyfieldins",
    industry: "Insurance",
    contacts: ["Paul Anders, Branch Manager"],
    stage: "IN_CONVERSATION",
    owner: "R",
    ask: 1500,
    // Talking, but nobody set the next step (no follow-up): what "replied but no follow-up" finds.
    notes:
      "Sponsored $1,000 last season. Paul hinted at $1,500 this year if we add their name to the trailer. Needs the request in writing before their January budget meeting.",
    lastYear: { touches: ["2025-09-24 R fair | Met Paul at last fall's career fair", "2025-09-26 R thanks* | Paul replied, open to $1,000"], committed: "2025-12-02" },
    touches: [
      "2026-08-11 R renew* | Renewal sent. Paul asked about trailer branding",
      "2026-10-06 R call | Call with Paul. $1,500 is likely if the trailer branding works",
      "2026-11-10 R email | Sent the trailer mockup. Riley is handing this one off",
    ],
    talks: "2026-08-26",
  },
  {
    name: "Lumenray Lighting",
    site: "lumenray",
    industry: "LED lighting",
    contacts: ["Sofia Marchetti, Product Marketing"],
    stage: "COMMITTED",
    owner: "R",
    ask: 600,
    notes: "Gave LED light bars last season. Renewed after the night test video: light bars plus $600. Sofia prefers email and wants night race photos for their catalog.",
    lastYear: { touches: ["2025-09-16 R first* | Sofia replied the same week"], committed: "2025-10-01" },
    touches: ["2026-08-05 R renew* | Renewal sent. Sofia wants night test video", "2026-11-19 R email | Sent the night test video", "2026-11-26 R email | Sofia confirmed the light bars and $600 for this season"],
    talks: "2026-08-19",
    closed: "2026-11-26",
  },
  {
    name: "Tessellate Data",
    site: "tessellatedata",
    industry: "Cloud and data",
    contacts: ["Kenji Watanabe, Developer Relations"],
    stage: "COMMITTED",
    owner: "J",
    ask: 2000,
    notes: "Committed $2,000 in cloud credits for the telemetry dashboards. We owe Kenji a blog post about our telemetry stack in January. Answers fastest on LinkedIn.",
    touches: [
      "2026-10-21 J fair | Met Kenji at Industry Night",
      "2026-10-22 J thanks* | Thank-you note. Kenji replied about credits",
      "2026-11-09 J li | Sent the telemetry architecture on LinkedIn",
      "2026-11-25 J li | Asked for the credit application link",      "2026-12-02 J li | Kenji approved $2,000 in cloud credits",
    ],
    talks: "2026-11-02",
    closed: "2026-12-02",
  },
  {
    name: "Corvane Coatings",
    site: "corvane",
    industry: "Paint and coatings",
    contacts: ["Megan Doyle, Regional Sales Manager"],
    stage: "IN_CONVERSATION",
    owner: "T",
    claim: true,
    ask: 1000,
    followUp: "2026-12-06",
    notes: "Could paint the body and supply the clear coat, worth about $1,000. Megan needs panel dimensions and the color code. Wants the car at their spring customer event.",
    touches: [
      "2026-09-23 T fair | Met Megan at the fair",
      "2026-09-25 T thanks* | Thank-you note. Megan asked for panel dimensions",
      "2026-10-26 T email | Sent panel dimensions",
      "2026-11-20 T call | Megan is checking stock on the color. Call her back on the follow-up date",
    ],
    talks: "2026-10-12",
  },

  // ----- Replied -----
  {
    name: "Coilwerk Engineering",
    site: "coilwerk",
    industry: "Electric motors",
    contacts: ["Elena Ruiz, Engineering Director"],
    stage: "REPLIED",
    owner: "T",
    claim: true,
    ask: 2000,
    followUp: "2026-12-05",
    notes: "Could donate a hub motor, worth about $2,000. Elena wants the motor test data shared back with them. Email only: she travels a lot.",
    touches: [
      "2026-08-26 T first | Cold email, no reply",
      "2026-10-21 T fair | Met Elena at Industry Night",
      "2026-10-23 T thanks* | Thank-you note. Elena replied she can spare a hub motor",
      "2026-11-21 T email | Sent the data-sharing proposal",
    ],
  },
  {
    name: "Pitlane Parts Co",
    site: "pitlaneparts",
    industry: "Motorsport parts",
    contacts: ["Darnell Hughes, Owner"],
    stage: "REPLIED",
    owner: "R",
    claim: true,
    ask: 700,
    followUp: "2026-12-03",
    notes: "Discount on bearings and rod ends, maybe free brake pads. Darnell wants a parts list with part numbers. Prefers phone.",
    touches: [
      "2026-09-03 R first | First email",
      "2026-09-17 R follow* | Follow-up. Darnell replied asking for a parts list",
      "2026-11-19 R email | Sent the parts list",      "2026-11-30 R call | Went through the part numbers with Darnell by phone",
    ],
  },
  {
    name: "Wrenfield Engineering",
    site: "wrenfieldeng",
    industry: "Engineering consulting",
    contacts: ["Abigail Turner, Principal Engineer", "Sam Patel, Recruiting Coordinator"],
    stage: "REPLIED",
    owner: "J",
    claim: true,
    ask: 1500,
    followUp: "2026-12-08",
    notes: "Ask $1,500, or a structural review of the roll hoop. Abigail offered review hours. Sam wants a resume book.",
    touches: [
      "2026-09-23 J fair | Met Abigail and Sam at the fair",
      "2026-09-24 J thanks* | Thank-you note. Abigail replied offering review hours",
      "2026-11-16 J email | Sent roll hoop drawings for review",      "2026-11-27 J email | Sent the resume book to Sam",
    ],
  },
  {
    name: "Silverbirch Savings Bank",
    site: "silverbirchbank",
    industry: "Banking",
    contacts: ["Laura Benson, Community Banking Officer"],
    stage: "REPLIED",
    owner: "R",
    ask: 1000,
    followUp: "2026-12-18",
    notes: "Ask $1,000. Requests go through their spring giving round, and the form opens in January. Laura asked us to check back in December.",
    touches: ["2026-09-09 R first* | First email. Laura replied about the spring giving round", "2026-10-07 R email | Sent the packet so it is on file", "2026-11-27 R email | Checked in. The giving form opens January 8"],
  },
  {
    name: "Plainsview Wind Energy",
    site: "plainsviewwind",
    industry: "Wind energy",
    contacts: ["Kevin Osei, Partnerships Manager"],
    stage: "REPLIED",
    owner: "T",
    claim: true,
    ask: 2500,
    followUp: "2026-12-11",
    notes: "Ask $2,500. Kevin likes the clean energy angle and wants a booth at our spring showcase. Their budget decision is in December.",
    touches: [
      "2026-08-27 T first | Cold email, no reply",
      "2026-09-23 T fair | Met Kevin at the fair",
      "2026-09-24 T thanks* | Thank-you note. Kevin wants the showcase details",
      "2026-11-23 T email | Sent the showcase details",      "2026-12-01 T email | Sent Kevin the booth layout for the spring showcase",
    ],
  },
  {
    name: "Duskfire Coffee Roasters",
    site: "duskfirecoffee",
    industry: "Coffee roaster",
    contacts: ["Ivy Morales, Owner"],
    stage: "REPLIED",
    owner: "R",
    claim: true,
    ask: 300,
    followUp: "2026-12-16",
    notes: "Coffee for build nights all season, plus $300. Ivy prefers that we stop by the roastery. Logo on the team shirts.",
    touches: ["2026-10-05 R first*3 | First email. Ivy replied within hours", "2026-11-02 R visit | Stopped by the roastery. She wants a shirt mockup", "2026-12-04 R email | Sent the shirt mockup with the logo on the sleeve"],
  },
  {
    name: "Gearloft 3D Printing",
    site: "gearloft",
    industry: "3D printing",
    contacts: ["Theo Lambert, Applications Engineer"],
    stage: "REPLIED",
    owner: "J",
    claim: true,
    ask: 500,
    followUp: "2026-12-12",
    notes: "Printed cooling ducts and brackets, worth about $500. Theo wants STEP files and a photo of the parts on the car.",
    touches: [
      "2026-09-23 J fair | Met Theo at the fair",
      "2026-09-24 J thanks* | Thank-you note. Theo offered printed parts",
      "2026-11-11 J email | Sent STEP files for the ducts",      "2026-12-02 J email | Sent a photo of the printed ducts on the car",
    ],
  },
  {
    name: "Ambermoor Law Group",
    site: "ambermoorlaw",
    industry: "Law firm",
    contacts: ["Gregory Walsh, Managing Partner"],
    stage: "REPLIED",
    owner: "J",
    ask: 750,
    // Replied, but nobody set the next step yet (no follow-up).
    notes: "Ask $750. Gregory is a club alumnus and wants an invite to the season reveal. Prefers a formal letter by email.",
    touches: [
      "2026-09-10 J first | First email",
      "2026-09-24 J follow* | Follow-up. Gregory replied: he raced with the club as a student",
      "2026-11-05 J email | Sent the season reveal invite",
    ],
  },
  {
    name: "Orbitek Sensors",
    site: "orbiteksensors",
    industry: "Sensors",
    contacts: ["Rachel Ndlovu, Field Applications Engineer"],
    stage: "REPLIED",
    owner: "T",
    claim: true,
    ask: 900,
    followUp: "2026-12-15",
    notes: "In-kind wheel speed and temperature sensors, worth about $900. Rachel wants a list of sensor locations on the car.",
    touches: [
      "2026-10-21 T fair | Met Rachel at Industry Night",
      "2026-10-22 T thanks* | Thank-you note. Rachel asked for sensor locations",
      "2026-12-01 T email | Sent the sensor location list",
    ],
  },

  // ----- Contacted -----
  {
    name: "Voltline Motors",
    site: "voltline",
    industry: "EV manufacturing",
    contacts: ["Dana Whitfield, University Relations Lead", "Jonah Feld, Powertrain Engineer"],
    stage: "CONTACTED",
    owner: "T",
    claim: true,
    ask: 2500,
    followUp: "2026-12-03",
    notes: "Interested in branding on a car body panel. Ask $2,500. Dana answers email on Mondays. Jonah could review the inverter setup.",
    touches: ["2026-10-14 T first | First email to Dana", "2026-10-28 T follow | Follow-up, no reply yet", "2026-11-18 T li | LinkedIn note to Jonah"],
  },
  {
    name: "Juniper Hill Credit Union",
    site: "juniperhillcu",
    industry: "Credit union",
    contacts: ["Beth Kowalski, Marketing Coordinator"],
    stage: "CONTACTED",
    owner: "T",
    claim: true,
    ask: 1500,
    followUp: "2026-12-08",
    notes: "Ask $1,500. Likes student community stories. Beth asked for an email after Thanksgiving.",
    touches: [
      "2026-08-24 T first | Cold email",
      "2026-09-23 T fair | Met Beth at the fair",
      "2026-09-25 T thanks | Thank-you note",
      "2026-11-02 T follow | Follow-up. Out of office until after Thanksgiving",      "2026-11-30 T email | Emailed Beth after Thanksgiving with two member stories",
    ],
  },
  {
    name: "Ironleaf Warehousing",
    site: "ironleaf",
    industry: "Warehousing",
    contacts: ["Carla Jimenez, Operations Lead"],
    stage: "CONTACTED",
    owner: "R",
    claim: true,
    ask: 800,
    followUp: "2026-12-07",
    notes: "Could store the car and trailer over the summer, or give $800. Carla prefers short emails.",
    touches: ["2026-10-12 R first | First email", "2026-10-26 R follow | Follow-up", "2026-11-23 R follow | Second follow-up"],
  },
  {
    name: "Thornbury Steel Supply",
    site: "thornburysteel",
    industry: "Steel supply",
    contacts: ["Mike Sorensen, Sales Manager"],
    stage: "REPLIED",
    owner: "J",
    ask: 600,
    followUp: "2026-12-04",
    notes: "Chromoly tube for the roll hoop, about $600. Mike asked us to call the counter rather than email.",
    touches: ["2026-10-01 J first | First email", "2026-10-15 J follow | Follow-up", "2026-11-03 J call | Left a voicemail at the counter", "2026-11-30 J call*20 | Called the counter again. Mike will quote the chromoly tube at cost"],
  },
  {
    name: "Boltwright Fasteners",
    site: "boltwright",
    industry: "Fasteners",
    contacts: ["Dev Malhotra, Territory Rep"],
    stage: "CONTACTED",
    owner: "R",
    claim: true,
    ask: 400,
    followUp: "2026-12-09",
    notes: "A fastener kit for the whole car, about $400. Dev wants a bill of materials.",
    touches: ["2026-09-23 R fair | Met Dev at the fair", "2026-09-25 R thanks | Thank-you note", "2026-11-04 R follow | Follow-up with the bill of materials", "2026-12-04 R email | Sent the bill of materials with quantities"],
  },
  {
    name: "Glimmerglass Optics",
    site: "glimmerglass",
    industry: "Optics",
    contacts: ["Yara Haddad, Marketing Lead"],
    stage: "CONTACTED",
    owner: "J",
    ask: 1000,
    followUp: "2026-12-17",
    notes: "Ask $1,000, or a lens for the onboard camera. Yara is active on LinkedIn.",
    touches: ["2026-09-14 J first | First email", "2026-09-28 J follow | Follow-up", "2026-11-09 J li | LinkedIn message to Yara", "2026-11-29 J li | Asked Yara about a lens for the onboard camera"],
  },
  {
    name: "Quarrystone Construction",
    site: "quarrystone",
    industry: "Construction",
    contacts: ["Hank Morrow, Project Executive"],
    stage: "CONTACTED",
    owner: "R",
    ask: 1500,
    followUp: "2026-12-04",
    notes: "Ask $1,500. They sponsor campus events through their foundation, and the application closes in January.",
    touches: ["2026-08-31 R first | First email", "2026-09-14 R follow | Follow-up", "2026-10-19 R follow | Second follow-up", "2026-11-02 R li | LinkedIn note to Hank about the foundation application", "2026-12-01 R email | Asked Hank for the foundation application link"],
  },
  {
    name: "Helixport Telecom",
    site: "helixport",
    industry: "Telecom",
    contacts: ["Priscilla Grant, Community Affairs"],
    stage: "REPLIED",
    owner: "J",
    claim: true,
    ask: 2000,
    followUp: "2026-12-05",
    notes: "Ask $2,000 for telemetry radios. Priscilla wants a short video pitch.",
    touches: [
      "2026-08-25 J first | Cold email",
      "2026-09-23 J fair | Met Priscilla at the fair",
      "2026-09-24 J thanks | Thank-you note",
      "2026-11-12 J follow | Follow-up with the video pitch",      "2026-12-03 J email*5 | Sent the finished video pitch. Priscilla wants to show it to her team",
    ],
  },
  {
    name: "Marigold Print & Apparel",
    site: "marigoldprint",
    industry: "Printing and apparel",
    contacts: ["Jess Albright, Owner"],
    stage: "CONTACTED",
    owner: "R",
    claim: true,
    ask: 450,
    followUp: "2026-12-12",
    notes: "Team shirts and banner printing at cost, maybe free. Jess needs vector logos.",
    touches: ["2026-09-23 R fair | Met Jess at the fair", "2026-09-24 R thanks | Thank-you note", "2026-10-29 R follow | Follow-up with vector logos", "2026-11-30 R email | Sent the vector logos"],
  },
  {
    name: "Siltrace Semiconductors",
    site: "siltrace",
    industry: "Semiconductors",
    contacts: ["Arjun Mehta, University Relations"],
    stage: "REPLIED",
    owner: "J",
    ask: 3000,
    followUp: "2026-12-15",
    notes: "Ask $3,000, or gate drivers in-kind. Arjun said their budget opens in the new year.",
    touches: ["2026-10-21 J fair | Met Arjun at Industry Night", "2026-10-22 J thanks | Thank-you note", "2026-11-17 J follow | Follow-up", "2026-11-24 J email*28 | Sent the gate driver specs. Arjun answered about the January budget"],
  },
  {
    name: "Bluefen Software",
    site: "bluefen",
    industry: "Software",
    contacts: ["Noor Abbasi, Engineering Manager"],
    stage: "REPLIED",
    owner: "R",
    ask: 1000,
    followUp: "2026-12-19",
    notes: "Ask $1,000. Noor ran a student team herself. Prefers email.",
    touches: ["2026-10-20 R first | First email", "2026-11-03 R follow | Follow-up", "2026-11-24 R li | LinkedIn message to Noor", "2026-11-28 R email*6 | Short note about our telemetry software. Noor replied the same day"],
  },
  {
    name: "Cinderpath Athletics",
    site: "cinderpath",
    industry: "Sporting goods",
    contacts: ["Ellis Novak, Store Manager"],
    stage: "CONTACTED",
    owner: "J",
    ask: 500,
    followUp: "2026-12-10",
    notes: "Ask $500, or driver safety gear at cost. Ellis is at the store on weekends.",
    touches: ["2026-10-21 J fair | Met Ellis at Industry Night", "2026-10-23 J thanks | Thank-you note", "2026-11-20 J follow | Follow-up", "2026-11-28 J visit | Stopped by on Saturday. Ellis wants helmet sizes"],
  },
  {
    name: "Otterbrook Hardware",
    site: "otterbrookhw",
    industry: "Hardware store",
    contacts: ["Walt Kimura, Store Owner"],
    stage: "CONTACTED",
    owner: "R",
    ask: 300,
    followUp: "2026-12-11",
    notes: "Local store near campus. Gave $300 in tools last season. Walt prefers in-person visits.",
    lastYear: { touches: ["2025-10-09 R visit* | Stopped by. Walt offered $300 in tools"], committed: "2025-10-10" },
    touches: ["2026-10-05 R renew | Renewal note. No answer yet", "2026-11-09 R visit | Store was busy. Left the packet at the counter", "2026-11-25 R visit | Stopped by again. Walt will look at the packet this week"],
  },
  {
    name: "Arcwell Welding Supply",
    site: "arcwell",
    industry: "Welding supply",
    contacts: ["Dolores Vega, Branch Manager"],
    stage: "CONTACTED",
    owner: "J",
    claim: true,
    ask: 600,
    followUp: "2026-12-03",
    notes: "Welding gas and wire for the frame, about $600. Dolores asked for a call before Friday.",
    touches: ["2026-09-23 J fair | Met Dolores at the fair", "2026-09-25 J thanks | Thank-you note", "2026-11-06 J follow | Follow-up"],
  },
  {
    name: "Sundial Solar Installers",
    site: "sundialsolar",
    industry: "Solar installation",
    contacts: ["Marisol Ortega, Owner"],
    stage: "CONTACTED",
    owner: "R",
    ask: 1000,
    followUp: "2026-12-14",
    notes: "Ask $1,000. Marisol likes the clean energy angle.",
    touches: ["2026-11-02 R first | First email", "2026-11-16 R follow | Follow-up", "2026-12-03 R follow | Second follow-up with the clean energy angle"],
  },
  {
    name: "Nimbusfield Analytics",
    site: "nimbusfield",
    industry: "Data analytics",
    contacts: ["Henrik Dahl, Head of Talent"],
    stage: "CONTACTED",
    owner: "J",
    ask: 1500,
    followUp: "2026-12-22",
    notes: "Ask $1,500. Hiring data science interns. Henrik might sponsor a telemetry challenge.",
    touches: ["2026-11-10 J first | First email", "2026-11-24 J li | LinkedIn message to Henrik", "2026-12-02 J follow | Second follow-up"],
  },
  {
    name: "Hollowbrook Engineering Group",
    site: "hollowbrookeng",
    industry: "Civil engineering",
    contacts: ["Tessa Lund, Community Outreach"],
    stage: "CONTACTED",
    owner: "R",
    ask: 1200,
    followUp: "2026-12-16",
    notes: "Ask $1,200. Tessa asked for our nonprofit status letter.",
    touches: ["2026-09-16 R first | First email", "2026-09-30 R follow | Follow-up", "2026-11-11 R follow | Sent the status letter"],
  },
  {
    name: "Prairieline Rail Services",
    site: "prairieline",
    industry: "Rail services",
    contacts: ["Gordon Ames, Regional Director"],
    stage: "CONTACTED",
    owner: "J",
    ask: 2000,
    followUp: "2026-12-18",
    notes: "Ask $2,000. Gordon is a club alumnus, so a personal note is worth it.",
    touches: ["2026-10-07 J first | First email", "2026-10-21 J follow | Follow-up", "2026-11-18 J follow | Second follow-up", "2026-11-25 J li | LinkedIn note to Gordon from a fellow alumnus"],
  },
  {
    name: "Pressline Hydraulics",
    site: "pressline",
    industry: "Hydraulics",
    contacts: ["Omar Siddiqui, Sales Engineer"],
    stage: "CONTACTED",
    owner: "R",
    ask: 800,
    followUp: "2026-12-21",
    notes: "Brake line fittings, about $800. Omar prefers email with part numbers.",
    touches: ["2026-11-05 R first | First email", "2026-11-19 R follow | Follow-up with part numbers", "2026-12-04 R email | Sent the brake line part numbers"],
  },
  {
    name: "Larkspur Bakery",
    site: "larkspurbakery",
    industry: "Bakery",
    contacts: ["Fiona Reyes, Owner"],
    stage: "CONTACTED",
    owner: "J",
    ask: 200,
    followUp: "2026-12-23",
    notes: "Snacks for race day and $200. Fiona prefers visits on weekday mornings.",
    touches: ["2026-11-07 J visit | Stopped by. Fiona asked for a flyer", "2026-11-21 J email | Sent the flyer", "2026-11-24 J visit | Dropped off a second flyer with the race date"],
  },
  {
    name: "Wintergreen Medical Devices",
    site: "wintergreenmed",
    industry: "Medical devices",
    contacts: ["Alan Whitaker, University Recruiting"],
    stage: "CONTACTED",
    owner: "R",
    ask: 2500,
    followUp: "2026-12-09",
    notes: "Ask $2,500. Hires electrical majors for their device team. Alan asked for a resume book first.",
    touches: [
      "2026-09-23 R fair | Met Alan at the fair",
      "2026-09-24 R thanks | Thank-you note",
      "2026-10-15 R follow | Follow-up",
      "2026-11-12 R follow | Sent the resume book",      "2026-12-02 R email | Sent the resume book Alan asked for",
    ],
  },
  {
    name: "Fennimore Auto Body",
    site: "fennimoreauto",
    industry: "Auto body",
    contacts: ["Rick Salazar, Shop Owner"],
    stage: "CONTACTED",
    owner: "J",
    claim: true,
    ask: 700,
    followUp: "2026-12-13",
    notes: "Could repair and fair the body panels, worth about $700. Rick prefers phone calls.",
    touches: ["2026-10-21 J fair | Met Rick at Industry Night", "2026-10-23 J thanks | Thank-you note", "2026-11-20 J follow | Follow-up", "2026-12-05 J call | Called Rick about the body panels"],
  },

  // ----- Declined -----
  {
    name: "Highmeadow Solar",
    site: "highmeadowsolar",
    industry: "Solar panels",
    contacts: ["Grant Ellison, Partnerships"],
    stage: "DECLINED",
    owner: "R",
    ask: 0,
    notes: "Sponsored $1,000 last season. Budget closed for this year: retry in spring when their new fiscal year starts. Grant was friendly and wants the season recap.",
    lastYear: { touches: ["2025-09-24 R fair | Met Grant at last fall's career fair", "2025-09-25 R thanks* | Grant replied, open to $1,000"], committed: "2025-10-20" },
    touches: ["2026-08-06 R renew* | Renewal sent. Grant replied their budget is closed for this year"],
    closed: "2026-08-07",
  },
  {
    name: "Granitepeak Financial",
    site: "granitepeak",
    industry: "Financial advisory",
    contacts: ["Lydia Moss, Office Manager"],
    stage: "DECLINED",
    owner: "J",
    ask: 0,
    notes: "Declined: they only give to registered charities. Ask the university foundation about routing a gift next year.",
    touches: ["2026-08-18 J first* | First email. Lydia replied they only sponsor registered charities"],
    closed: "2026-08-19",
  },
  {
    name: "Copperline Cable",
    site: "copperlinecable",
    industry: "Wire and cable",
    contacts: ["Victor Lin, Marketing Director"],
    stage: "DECLINED",
    owner: "T",
    ask: 0,
    notes: "Declined for this year: no student sponsorships until their new program launches. Victor said to try again next fall.",
    touches: ["2026-08-20 T first | First email", "2026-09-03 T follow* | Follow-up. Victor said no student sponsorships this year"],
    closed: "2026-09-04",
  },
  {
    name: "Bellhaven Hotels",
    site: "bellhavenhotels",
    industry: "Hospitality",
    contacts: ["Simone Archer, Sales Manager"],
    stage: "DECLINED",
    owner: "R",
    ask: 0,
    notes: "Declined, not a fit. Simone offered a discounted room block for the race weekend instead.",
    touches: ["2026-09-02 R first* | First email. Simone replied it is not a fit"],
    closed: "2026-09-03",
  },
  {
    name: "Driftwood Outdoor Gear",
    site: "driftwoodoutdoor",
    industry: "Outdoor retail",
    contacts: ["Nate Carrow, Store Manager"],
    stage: "DECLINED",
    owner: "J",
    ask: 0,
    notes: "Declined cash. Nate offered a 15% team discount code instead.",
    touches: ["2026-09-23 J fair | Met Nate at the fair", "2026-09-25 J thanks* | Thank-you note. Nate replied no cash this year"],
    closed: "2026-09-28",
  },
  {
    name: "Ravenhurst Pharmaceuticals",
    site: "ravenhurstpharma",
    industry: "Pharmaceuticals",
    contacts: ["Elise Fontaine, Campus Relations"],
    stage: "DECLINED",
    owner: "T",
    ask: 0,
    notes: "Declined: company policy rules out motorsport sponsorships. Elise is open to a STEM outreach partnership instead.",
    touches: ["2026-10-21 T fair | Met Elise at Industry Night", "2026-10-22 T thanks* | Thank-you note. Elise replied that policy rules out motorsport"],
    closed: "2026-10-23",
  },
  {
    name: "Mossgrove Realty",
    site: "mossgroverealty",
    industry: "Real estate",
    contacts: ["Dean Whitlock, Broker"],
    stage: "DECLINED",
    owner: "R",
    ask: 0,
    notes: "Declined, budget spent for the year. Dean asked us to reach out in August, before their budget is set.",
    touches: ["2026-09-21 R first | First email", "2026-10-05 R follow* | Follow-up. Dean said this year's budget is spent"],
    closed: "2026-10-06",
  },

  // ----- Not contacted: fresh leads (no date, nobody holds them) -----
  {
    name: "Starling Grid Services",
    site: "starlinggrid",
    industry: "Grid services",
    contacts: ["Evelyn Park, Community Relations"],
    stage: "NOT_CONTACTED",
    owner: "T",
    ask: 2000,
    notes: "Sponsors engineering teams through their community fund. Ask $2,000. Applications are reviewed quarterly.",
  },
  {
    name: "Brightcell Batteries Inc",
    site: "brightcell",
    industry: "Battery cells",
    contacts: ["Marcus Lee, Campus Recruiter"],
    stage: "NOT_CONTACTED",
    owner: "T",
    ask: 5000,
    notes: "Added from the Industry Night sign-up sheet. Same website as Brightcell Batteries, so Coppice flagged it as a possible duplicate for someone to decide.",
  },
  {
    name: "Wexley Automation",
    site: "wexleyautomation",
    industry: "Industrial automation",
    contacts: ["Jamal Okafor, Talent Acquisition"],
    stage: "NOT_CONTACTED",
    owner: "R",
    ask: 4000,
    notes: "Recruits mechanical and electrical majors. Ask $4,000.",
  },
  {
    name: "Cobaltwave Robotics",
    site: "cobaltwave",
    industry: "Robotics",
    contacts: ["Mina Sato, Outreach Lead"],
    stage: "NOT_CONTACTED",
    owner: "J",
    ask: 1500,
    notes: "Sponsored a campus robotics team last year. Ask $1,500.",
  },
  {
    name: "Pebblecreek Engineering",
    site: "pebblecreek",
    industry: "Mechanical engineering",
    contacts: ["Colin Barrett, Founder"],
    stage: "NOT_CONTACTED",
    owner: "T",
    ask: 1000,
    notes: "Small firm founded by a club alumnus. Ask $1,000.",
  },
  {
    name: "Arborline Freight",
    site: "arborline",
    industry: "Trucking",
    contacts: ["Teresa Kim, Fleet Manager"],
    stage: "NOT_CONTACTED",
    owner: "R",
    ask: 1200,
    notes: "Could lend a truck for race weekend. Ask $1,200 or the truck.",
  },
  {
    name: "Quillfeather Design Studio",
    site: "quillfeather",
    industry: "Graphic design",
    contacts: ["Ava Lindgren, Creative Director"],
    stage: "NOT_CONTACTED",
    owner: "J",
    ask: 0,
    notes: "Could design the car's livery in-kind.",
  },
  {
    name: "Ridgelock Security Systems",
    site: "ridgelock",
    industry: "Security systems",
    contacts: ["Derek Fong, Regional Manager"],
    stage: "NOT_CONTACTED",
    owner: "T",
    ask: 800,
    notes: "Office near campus. Ask $800.",
  },
  {
    name: "Ashgrove Precision",
    site: "ashgroveprecision",
    industry: "Precision machining",
    contacts: ["Lena Hoffmann, Operations Director"],
    stage: "NOT_CONTACTED",
    owner: "R",
    ask: 1500,
    notes: "Five-axis shop. Could machine the motor mount. Ask $1,500 or in-kind.",
  },
  {
    name: "Lanternfly Software",
    site: "lanternfly",
    industry: "Embedded software",
    contacts: ["Ravi Shah, CTO"],
    stage: "NOT_CONTACTED",
    owner: "J",
    ask: 1000,
    notes: "Embedded tools vendor. Might give debugger licenses.",
  },
  {
    name: "Thistledown Farm Equipment",
    site: "thistledown",
    industry: "Farm equipment",
    contacts: ["Clara Jensen, Dealer Principal"],
    stage: "NOT_CONTACTED",
    owner: "T",
    ask: 1000,
    notes: "Dealership near the race track. Ask $1,000.",
  },
  {
    name: "Gravelpoint Concrete",
    site: "gravelpoint",
    industry: "Concrete",
    contacts: ["Luis Medina, Plant Manager"],
    stage: "NOT_CONTACTED",
    owner: "R",
    ask: 500,
    notes: "Plant on the road to campus. Ask $500.",
  },

  // ----- Not contacted, with a first touch planned -----
  {
    name: "Strandwise Wire Harness",
    site: "strandwise",
    industry: "Wiring harness",
    contacts: ["Nina Torres, Business Development"],
    stage: "NOT_CONTACTED",
    owner: "R",
    claim: true,
    ask: 1200,
    followUp: "2026-12-10",
    notes: "Could make the harness for the steering column. Ask $1,200. First email planned after finals.",
  },
  {
    name: "Saltmarsh Tool Supply",
    site: "saltmarshtools",
    industry: "Tool supply",
    contacts: ["Gus Whitman, Store Manager"],
    stage: "NOT_CONTACTED",
    owner: "J",
    ask: 1000,
    followUp: "2026-12-07",
    notes: "Opening a new store near campus in December. First visit planned for opening week. Ask $1,000.",
  },
  {
    name: "Duneview Motorsports Park",
    site: "duneviewpark",
    industry: "Race track",
    contacts: ["Hollis Grey, Events Manager"],
    stage: "NOT_CONTACTED",
    owner: "J",
    claim: true,
    ask: 0,
    followUp: "2026-12-12",
    notes: "Could host a test day on the track. Jordan meets them at the winter open house.",
  },
  {
    name: "Sprocketworks Bicycle Co",
    site: "sprocketworks",
    industry: "Bicycles",
    contacts: ["Penny Lowe, Owner"],
    stage: "NOT_CONTACTED",
    owner: "T",
    ask: 300,
    followUp: "2026-12-02",
    notes: "Bike shop near campus. Ask $300. A first visit was planned for last week.",
  },
];

export const DEMO_SPONSORS: DemoSponsor[] = SPECS.map(sponsor);
