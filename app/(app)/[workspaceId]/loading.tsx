import { QueueSkeleton } from "@/components/ledger/skeleton";

// Shown at once inside the shell while a workspace page loads (the queue, and any page below without
// its own loading.tsx), in the queue's shape, so a slow navigation never looks like a click that did
// nothing.
export default function Loading() {
  return <QueueSkeleton />;
}
