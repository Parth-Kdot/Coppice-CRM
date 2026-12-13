import { NewCompanySkeleton } from "@/components/ledger/skeleton";

// Shown at once while the add-company page loads: the way back, the heading, then the form box.
export default function NewCompanyLoading() {
  return <NewCompanySkeleton />;
}
