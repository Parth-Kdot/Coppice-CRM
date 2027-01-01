import { reviewMode } from "@/preview/mode";

// A small made-up sheet for trying Import: a title row, a status column, extra columns, a totals row, a
// bad email, a bad website, a duplicate and a do-not-contact row, so every new message in Import has something to say.
const SHEET = `Sponsor tracker 2026,,,,,,,,
Company,Contact,Email,Website,Status,Industry,Notes,Tier,Last emailed
Birchline Tools,Maya Ortiz,maya@birchline.example.com,birchline.example.com,Emailed twice,Manufacturing,Met at the fall fair,Gold,2026-11-20
Copper Fern Labs,Owen Park,owen@copperfern.example.com,copperfern.example.com,Said yes,Software,Wants a logo on the trailer,Silver,2026-10-02
Dovetail Freight,,not an email,dovetail.example.com,Not yet,Logistics,,,
Elmstead Dental,Priya Shah,priya@elmstead.example.com,see card,Maybe next semester,Healthcare,Ask again in spring,Bronze,2026-09-15
Fieldstone Bank,Tom Reyes,tom@fieldstone.example.com,fieldstone.example.com,No,Finance,Budget closed,,2026-09-01
Gable Print Co,Ana Ruiz,ana@gableprint.example.com,gableprint.example.com,DO NOT CONTACT,Printing,Asked us to stop,,2026-05-11
Harbor Signs,Lee Moss,lee@harborsigns.example.com,harborsigns.example.com,mtg scheduled,Printing,Call on Tuesday,Gold,2026-12-01
"Birchline Tools, Inc.",Maya Ortiz,maya@birchline.example.com,birchline.example.com,DNC,Manufacturing,Second row for the same company,,2026-12-02
Company,Contact,Email,Website,Status,Industry,Notes,Tier,Last emailed
Total,8,,,,,,,
`;

export function GET() {
  if (!reviewMode()) return new Response("Not found", { status: 404 });
  return new Response(SHEET, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="practice-sheet.csv"' } });
}
