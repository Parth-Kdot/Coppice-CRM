// Recorded Prospect Scout fixtures: a peer club's sponsor page as a logo wall, a career fair list
// and the model's recorded reply for them. tests/scout-checks.test.ts and tests/scout.test.ts use
// them, and the f2:scout eval suite can reuse them as labelled cases (expected names below).

export const LOGO_WALL_URL = "https://hackriverbend.example/sponsors";
export const FAIR_URL = "https://careers.riverbend.example/fair/employers";

export const LOGO_NAMES = [
  "Acme Robotics",
  "Caterpillar",
  "Cummins",
  "Deere",
  "Allegion",
  "Salesforce",
  "Zebra Labs",
  "Rivet",
  "3M",
  "Steel Dynamics",
  "Kroger",
  "Duke Energy",
] as const;

// Each logo links to its own site, as real sponsor walls do, so two-word names are corroborated.
const LOGO_SITES: Record<(typeof LOGO_NAMES)[number], string> = {
  "Acme Robotics": "https://www.acmerobotics.com/",
  Caterpillar: "https://www.caterpillar.com/",
  Cummins: "https://www.cummins.com/careers",
  Deere: "https://www.deere.com/",
  Allegion: "https://www.allegion.com/",
  Salesforce: "https://www.salesforce.com/",
  "Zebra Labs": "https://zebralabs.io/",
  Rivet: "https://rivet.example/",
  "3M": "https://www.3m.com/",
  "Steel Dynamics": "https://www.steeldynamics.com/",
  Kroger: "https://www.kroger.com/",
  "Duke Energy": "https://www.duke-energy.com/",
};

export const LOGO_WALL_HTML = `<!doctype html><html><head><title>Sponsors | HackRiverbend</title></head><body>
<h1>Our Sponsors</h1>
<h2>Gold Sponsors</h2>
<div class="tier">
${LOGO_NAMES.map((name) => `  <div class="logo"><a href="${LOGO_SITES[name]}"><img src="/logos/${name.toLowerCase().replace(/\W+/g, "-")}.png" alt="${name}"></a></div>`).join("\n")}
</div>
<p>Thank you to Jane Doe for her support, and to Dr. Patel for judging.</p>
<p>Want to sponsor? Write to sponsor@hackriverbend.example.</p>
</body></html>`;

export const FAIR_HTML = `<html><body>
<h1>Fall Career Fair employers</h1>
<ul>
<li>Morgan Stanley</li>
<li>Eli Lilly</li>
<li>Roche (booth 14)</li>
<li>Becton Dickinson</li>
</ul>
<p>Platinum Tier</p>
</body></html>`;

// What the model listed for the two pages: the logo wall's twelve, two people and a heading from
// it, and the fair's four (two with no link on the page, so they read as maybe a person).
export const RECORDED_REPLY = {
  companies: [
    ...LOGO_NAMES.map((name) => ({ page: 1, name, quote: name })),
    { page: 1, name: "Jane Doe", quote: "Thank you to Jane Doe for her support, and to Dr. Patel for judging." },
    { page: 1, name: "Dr. Patel", quote: "Thank you to Jane Doe for her support, and to Dr. Patel for judging." },
    { page: 1, name: "Gold Sponsors", quote: "Gold Sponsors" },
    { page: 2, name: "Morgan Stanley", quote: "Morgan Stanley" },
    { page: 2, name: "Eli Lilly", quote: "Eli Lilly" },
    { page: 2, name: "Roche", quote: "Roche (booth 14)" },
    { page: 2, name: "Becton Dickinson", quote: "Becton Dickinson" },
  ],
};

// What code keeps from RECORDED_REPLY: the twelve logos and Roche. The fair's two-word names have no
// link to their own site on the page, so they are dropped as maybe a person (the accepted trade-off).
export const EXPECTED_KEPT = [...LOGO_NAMES, "Roche"];
export const EXPECTED_MAYBE_PERSON = ["Jane Doe", "Dr. Patel", "Morgan Stanley", "Eli Lilly", "Becton Dickinson"];
