import { BoardSkeleton } from "@/components/ledger/skeleton";
import "@/components/ledger/board.css";

// Shown at once while the board loads: the board's own toolbar and ruled columns of placeholder
// slips, in the board's layout at every width, so the real board lands on it without a jump.
export default function BoardLoading() {
  return <BoardSkeleton />;
}
