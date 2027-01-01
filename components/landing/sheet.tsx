import { SHEET } from "./copy";

// Straight after the hero: what goes wrong when a club keeps sponsorship in a shared sheet, and the
// three things Coppice does about it, in the same order. Plain text on the page, outside the pinned
// scene that follows, so it shows at every window size.
export function SheetCompare() {
  return (
    <section id="why" className="ld-sec ld-sheet" aria-labelledby="sheet-title">
      <div className="ld-wrap">
        <p className="ld-eyebrow">{SHEET.eyebrow}</p>
        <div className="ld-sheet-head">
          <h2 id="sheet-title" className="ld-h2">
            {SHEET.headline}
          </h2>
          <p className="ld-lede ld-sheet-problem">{SHEET.problem}</p>
        </div>
        <ul className="ld-sheet-answers">
          {SHEET.answers.map((answer) => (
            <li key={answer.title}>
              <h3 className="ld-h3">{answer.title}</h3>
              <p>{answer.body}</p>
            </li>
          ))}
        </ul>
        <p className="ld-sheet-bring">{SHEET.bring}</p>
      </div>
    </section>
  );
}
