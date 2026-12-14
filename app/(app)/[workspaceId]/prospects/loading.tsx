import { ProspectsSkeleton } from "@/components/ledger/skeleton";

// Shown at once while Find prospects loads: the heading, the Scout box, then the suggestions.
export default function ProspectsLoading() {
  return <ProspectsSkeleton />;
}
