import { FactsSkeleton } from "@/components/ledger/skeleton";

// Shown at once while the fact sheet loads: the packet box, then the verified facts.
export default function FactsLoading() {
  return <FactsSkeleton />;
}
