import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { prisma, withTenant } from "@/lib/db";
import { MCP_SCOPES, mcpResourceUrl } from "@/lib/mcp/config";
import { siteUrl } from "@/lib/site-url";
import { listMyWorkspaces, listRestorable } from "@/lib/workspaces";
import type { Change, CompanyKind } from "./changes";

// Turns a route pattern into an address in the reviewer's own club.

// Which company page shows an entry. The one the club has, or any company when it has none like that.
function companyWhere(kind: CompanyKind, userId: string): Prisma.CompanyWhereInput {
  switch (kind) {
    case "yours":
      return { claimedById: userId, outreach: { some: {} } };
    case "closed":
      return { stage: "COMMITTED" };
    case "duplicate":
      return { name: { endsWith: ", Inc." } };
    case "undated":
      return { stage: "CONTACTED", nextFollowUpAt: null };
  }
}

export async function pathFor(route: string, change: Pick<Change, "open" | "company">, userId: string | null): Promise<string | null> {
  let path = route + (change.open ?? "");
  if (!path.includes("[")) return path;
  if (!userId) return null;
  if (path.includes("[deletedId]")) {
    const [deleted] = await listRestorable(userId);
    return deleted ? path.replace("[deletedId]", deleted.id) : `${route}?list=1`;
  }
  const [first] = await listMyWorkspaces(userId);
  if (!first) return null;
  const workspaceId = first.workspace.id;
  path = path.replace("[workspaceId]", workspaceId);
  if (path.includes("[companyId]")) {
    const company = await withTenant({ userId, workspaceId }, async (tx) => {
      const pick = (where: Prisma.CompanyWhereInput) => tx.company.findFirst({ where: { ...where, workspaceId, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true } });
      return (await pick(companyWhere(change.company ?? "yours", userId))) ?? (await pick({}));
    });
    // A club with no companies yet: the page to add one.
    if (!company) return `/${workspaceId}/companies/new`;
    path = path.replace("[companyId]", company.id);
  }
  return path;
}

// The page where a person allows an agent only opens from a request Better Auth signed. This starts one
// for a made-up agent, the way a real agent does, and returns where Better Auth sends the browser.
export async function consentPath(cookie: string): Promise<string> {
  // Starts Better Auth, which writes the row for Coppice's own address that the agent is linked to below.
  await auth.$context;
  // Allow and Don't allow both lead back to the list of changes. One agent for each address.
  const callback = new URL("/changes", siteUrl()).toString();
  const agentId = `review-agent-${createHash("sha256").update(callback).digest("hex").slice(0, 12)}`;
  await prisma.oauthClient.createMany({
    data: [
      {
        id: agentId,
        clientId: agentId,
        name: "Review agent (made up)",
        createdAt: new Date(),
        updatedAt: new Date(),
        scopes: [...MCP_SCOPES],
        contacts: [],
        redirectUris: [callback],
        postLogoutRedirectUris: [],
        tokenEndpointAuthMethod: "none",
        applicationType: "web",
        grantTypes: ["authorization_code", "refresh_token"],
        responseTypes: ["code"],
        requirePKCE: true,
      },
    ],
    skipDuplicates: true,
  });
  await prisma.oauthClientResource.createMany({ data: [{ id: agentId, clientId: agentId, resourceId: mcpResourceUrl(), createdAt: new Date() }], skipDuplicates: true });
  const query = new URLSearchParams({
    response_type: "code",
    client_id: agentId,
    redirect_uri: callback,
    scope: MCP_SCOPES.join(" "),
    state: randomUUID(),
    code_challenge: createHash("sha256").update(randomUUID()).digest("base64url"),
    code_challenge_method: "S256",
    resource: mcpResourceUrl(),
    prompt: "consent",
  });
  const answer = await auth.handler(
    new Request(new URL(`/api/auth/oauth2/authorize?${query}`, siteUrl()), { headers: { cookie, accept: "text/html" } }),
  );
  const location = answer.headers.get("location");
  if (!location) return "/changes";
  const to = new URL(location, siteUrl());
  return to.pathname + to.search;
}
