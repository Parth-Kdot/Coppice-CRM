import { redirect } from "next/navigation";
import { requireMembershipOr404 } from "@/lib/authz";

// /<workspace>/companies has no page of its own: every company is on the board, so a typed or
// trimmed address lands there. A stranger gets the same 404 as anywhere else in the workspace.
export default async function CompaniesIndex({ params }: PageProps<"/[workspaceId]/companies">) {
  const { workspaceId } = await params;
  await requireMembershipOr404(workspaceId);
  redirect(`/${workspaceId}/board`);
}
