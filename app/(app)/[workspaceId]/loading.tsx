"use client";

import { usePathname } from "next/navigation";
import {
  AskSkeleton,
  BoardSkeleton,
  CapsuleSkeleton,
  CompanySkeleton,
  FactsSkeleton,
  ImportSkeleton,
  NewCompanySkeleton,
  ProspectsSkeleton,
  QueueSkeleton,
  RowsSkeleton,
  SettingsSkeleton,
  StatsSkeleton,
} from "@/components/ledger/skeleton";

// Shown at once inside the shell while a workspace page loads. This boundary sits above every page
// of the workspace, so it is the one a click reaches first whenever the page's own loading.tsx is
// not known to the browser yet (before a link has been prefetched, and always in development). It
// reads the address being opened and draws that page's skeleton, so opening the board never flashes
// the queue's shape first. It is a client component only to read that address.
export default function Loading() {
  const pathname = usePathname();
  const rest = pathname.split("/").slice(2);
  const [page, sub] = rest;
  if (!page) return <QueueSkeleton />;
  switch (page) {
    case "board":
      return <BoardSkeleton />;
    // /companies itself opens the board.
    case "companies":
      return sub === "new" ? <NewCompanySkeleton /> : sub ? <CompanySkeleton /> : <BoardSkeleton />;
    case "stats":
      return <StatsSkeleton />;
    case "ask":
      return <AskSkeleton />;
    case "capsule":
      return <CapsuleSkeleton />;
    case "facts":
      return <FactsSkeleton />;
    case "settings":
      return <SettingsSkeleton />;
    case "prospects":
      return <ProspectsSkeleton />;
    case "import":
      return <ImportSkeleton />;
    default:
      return <RowsSkeleton title rows={6} />;
  }
}
