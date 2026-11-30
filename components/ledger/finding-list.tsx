import type { Finding, FindingKind } from "@/lib/claim-rules";
import "./findings.css";

// One list of Claim Checker findings (kind, the flagged words, and why), shared by the draft panel
// and the template rows in Settings. Plain markup with no state, so it renders on either side.

export const KIND_LABELS: Record<FindingKind, string> = {
  number: "Number",
  link: "Link",
  history: "History",
  unsupported: "Not in the facts",
};

export function FindingList({ findings }: { findings: Finding[] }) {
  return (
    <ul className="lg-findings">
      {findings.map((f) => (
        <li key={`${f.kind}:${f.quote}`}>
          <span className="lg-fkind">{KIND_LABELS[f.kind]}</span>
          <span>
            <mark className="lg-flag">{f.quote}</mark>
            <span className="lg-fwhy">{f.reason}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
