import Link from "next/link";
import { DuplicateIcon } from "./icons";

// The small "Possible duplicate" tag on a company row that is in an open look-alike pair
// (lib/company-pairs.ts companiesInOpenPairs). The company's own page names the other one (`others`). It links to the board's review sheet, where the pair
// is kept as two companies or one is archived. On a board slip (one stretched link, with little room)
// it is a small mark, the two-sheets icon, with the words in its title and for screen readers; the
// board's More menu already leads to the review. Styled in ledger.css.

export const DUPLICATE_TAG_TITLE = "Coppice flagged this as possibly the same company as another one. Review the pair under Board, More, Possible duplicates.";

export const duplicateReviewHref = (workspaceId: string) => `/${workspaceId}/board?dupes=1`;

export function DuplicateTag({ workspaceId, plain = false, others }: { workspaceId: string; plain?: boolean; others?: string[] }) {
  if (plain) {
    return (
      <span className="lg-duptag" data-mark="" title={DUPLICATE_TAG_TITLE}>
        <DuplicateIcon size={13} />
        <span className="lg-sr">Possible duplicate</span>
      </span>
    );
  }
  return (
    <Link href={duplicateReviewHref(workspaceId)} className="lg-duptag" title={DUPLICATE_TAG_TITLE}>
      Possible duplicate{others && others.length > 0 ? ` of ${others[0]}${others.length > 1 ? ` and ${others.length - 1} more` : ""}` : ""}
    </Link>
  );
}
