// "Sample" beside a made-up company from the sample sheet (lib/import-sample.ts), wherever companies are
// listed, so nobody writes to one. Styled in ledger.css.
export function SampleTag() {
  return (
    <span className="lg-sampletag-co" title="Made up, from Coppice's sample sheet. Nobody to write to.">
      Sample
    </span>
  );
}
