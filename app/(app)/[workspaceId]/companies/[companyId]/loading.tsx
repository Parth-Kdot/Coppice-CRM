import { CompanySkeleton } from "@/components/ledger/skeleton";

// Shown at once while a company page loads (its data is one transaction, but a long history takes
// a moment): the way back, then the sheet's two pages and the outreach under them.
export default function Loading() {
  return <CompanySkeleton />;
}
