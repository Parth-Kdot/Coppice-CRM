import type { Metadata } from "next";
import { CompanyForm } from "@/components/company-form";
import { ChevronLeftIcon } from "@/components/ledger/icons";
import { PageHead } from "@/components/ledger/shared";
import { BackToList } from "@/components/ledger/shell";
import { requireMembershipOr404 } from "@/lib/authz";
import { listIndustries } from "@/lib/companies";
import { prospectPrefill } from "@/lib/research/prospects";
import { createCompany, unarchiveCompany } from "../actions";
import "@/components/ledger/company.css";
import { pageTitle } from "../../page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/companies/new">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Add a company");
}

// Add one company by hand. Look-alikes, archived ones included, are shown before anything is saved:
// open the existing one, bring an archived one back, or keep both as separate entries.
// ?prospect=<id> opens it filled in from a Prospect Scout suggestion (a new one of this workspace,
// while AI is on; anything else opens the plain form). Saving works exactly the same.
export default async function NewCompanyPage({ params, searchParams }: PageProps<"/[workspaceId]/companies/new">) {
  const { workspaceId } = await params;
  const { prospect } = await searchParams;
  const { userId } = await requireMembershipOr404(workspaceId);
  const prospectId = typeof prospect === "string" && prospect.length > 0 && prospect.length <= 64 ? prospect : null;
  const [industries, prefill] = await Promise.all([listIndustries({ userId, workspaceId }), prospectId ? prospectPrefill({ userId, workspaceId }, prospectId) : Promise.resolve(null)]);

  return (
    <div className="lg-sheetwrap">
      {/* The same way back as a company page: above the heading, to the list you came from. */}
      <BackToList workspaceId={workspaceId} className="lg-back" icon={<ChevronLeftIcon size={18} />} />
      <PageHead title="Add a company" sub={prefill ? "Filled in from a Prospect Scout suggestion. Check it, then save. We check for possible duplicates before saving." : "We check for possible duplicates before saving."} />
      <CompanyForm
        mode="create"
        workspaceId={workspaceId}
        industries={industries}
        save={createCompany}
        unarchive={unarchiveCompany}
        {...(prefill ? { initial: { name: prefill.name, industry: "", website: prefill.website, notes: prefill.notes }, prospectId: prefill.prospectId } : {})}
      />
    </div>
  );
}
