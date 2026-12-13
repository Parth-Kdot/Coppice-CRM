import { StatsSkeleton } from "@/components/ledger/skeleton";

// Shown at once while stats load: the pipeline's stage tiles, Best and worst, then the templates table.
export default function StatsLoading() {
  return <StatsSkeleton />;
}
