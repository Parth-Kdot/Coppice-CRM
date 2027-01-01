import type { Metadata } from "next";
import { CsvImporter } from "@/components/importer/importer";
import { ChevronLeftIcon } from "@/components/ledger/icons";
import { PageHead } from "@/components/ledger/shared";
import { BackToList } from "@/components/ledger/shell";
import { requireMembershipOr404 } from "@/lib/authz";
import { isDemoWorkspace } from "@/lib/demo/create";
import { smartOptions } from "@/lib/smart-import";
import { previewImport, removeSampleCompanies, runImport } from "./actions";
import { readSmartChunk, runSmartImport, startSmartRead, suggestColumns } from "./smart-actions";
import "@/components/ledger/company.css";
import "@/components/ledger/pages.css";
import { pageTitle } from "../page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/import">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Import");
}

// Smart import's AI calls run in the page's server actions; the overall AI deadline is 100 s.
export const maxDuration = 120;

// Import: any member may add companies from a spreadsheet. Drop a file, check what it will do,
// import; the server checks the file again at every step.
export default async function ImportPage({ params, searchParams }: PageProps<"/[workspaceId]/import">) {
  const { workspaceId } = await params;
  const me = await requireMembershipOr404(workspaceId);
  // A demo copy imports only the sample sheet, and Smart import (which a demo copy keeps off) isn't offered.
  const demo = await isDemoWorkspace(workspaceId);
  // Smart import is only offered while AI is on for the workspace (its actions refuse otherwise).
  const options = await smartOptions(me);
  const smart = options.aiOn && !demo ? { options, suggest: suggestColumns, start: startSmartRead, read: readSmartChunk, run: runSmartImport } : undefined;
  // "Try it with sample companies" on the first-run page opens this with ?sample=1.
  const startWithSample = [(await searchParams).sample].flat()[0] === "1";

  return (
    <div className="lg-page-import">
      {/* The same way back as Add a company: above the heading, to the list you came from. */}
      <BackToList workspaceId={workspaceId} className="lg-back" icon={<ChevronLeftIcon size={18} />} />
      <PageHead
        title="Import companies"
        sub={
          demo
            ? "In your own workspace you bring in the spreadsheet you already keep. Here, try it with a sample sheet."
            : "Bring in the spreadsheet you already keep. Upload a .csv, or copy the cells in Sheets or Excel and paste them (up to 2,000 rows)."
        }
      />
      <CsvImporter workspaceId={workspaceId} preview={previewImport} run={runImport} smart={smart} demo={demo} startWithSample={startWithSample} removeSamples={removeSampleCompanies} />
    </div>
  );
}
