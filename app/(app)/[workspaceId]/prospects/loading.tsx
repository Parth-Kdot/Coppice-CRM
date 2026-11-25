import { RowsSkeleton } from "@/components/ledger/skeleton";

// Shown at once while Find prospects loads: the heading with its sub line, then a few ruled rows.
export default function ProspectsLoading() {
  return <RowsSkeleton title sub rows={4} />;
}
