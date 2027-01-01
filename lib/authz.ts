import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { OWNERS_ONLY } from "@/lib/messages";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { toRole, type Role } from "@/lib/roles";
import { currentSession } from "@/lib/session";
import { safeNextPath } from "@/lib/validation";
import { findWorkspaceRow } from "@/lib/workspace-row";

export { roleLabel, type Role } from "@/lib/roles";

export type Membership = { userId: string; workspaceId: string; role: Role };

// Thrown when someone is signed in but not allowed. Server actions catch it and
// return { ok: false, error } instead of showing an error page.
export class AuthzError extends Error {}

// The page's own path, set by proxy.ts. Only ever used through safeNextPath.
export { REQUEST_PATH_HEADER };

// The signed-in user, or a redirect to /signin. For pages and actions that need a session.
// A page that was asked for while signed out is passed along as ?next= (a path on this site only),
// so a shared company link opens that company after Google, not the workspace list.
//
// Cached per request (React cache): the layout, generateMetadata and the page each call this, and
// before it each one looked the session and user up again. A cache lives for one server render;
// server actions and route handlers are not inside one, so they always read afresh.
export const requireUser = cache(async () => {
  const session = await currentSession();
  if (!session) {
    const next = safeNextPath((await headers()).get(REQUEST_PATH_HEADER));
    redirect(next && next !== "/workspaces" ? `/signin?next=${encodeURIComponent(next)}` : "/signin");
  }
  return session.user;
});

// The checks themselves take a userId so tests can call them without a browser session.
// Cached per request by (userId, workspaceId), for the same reason as requireUser. Membership is
// still read once in every request, so someone removed from a workspace loses it on their next click.
export const checkMembership = cache(async (userId: string, workspaceId: string): Promise<Membership> => {
  // A workspace an owner deleted is closed to everyone from that moment, while it can still be restored
  // (lib/workspaces.ts). Every page, action, route and agent tool passes through here.
  const row = await prisma.membership.findFirst({
    where: { workspaceId, userId, workspace: { deletedAt: null } },
    select: { role: true },
  });
  // Same error whether the workspace doesn't exist, was deleted, or you aren't in it, so ids can't be probed.
  if (!row) throw new AuthzError("You are not a member of this workspace.");
  return { userId, workspaceId, role: toRole(row.role) };
});

export async function checkOwner(userId: string, workspaceId: string): Promise<Membership> {
  const membership = await checkMembership(userId, workspaceId);
  if (membership.role !== "owner") throw new AuthzError(OWNERS_ONLY.error);
  return membership;
}

// Every server action starts with one of these two.
export async function requireMembership(workspaceId: string): Promise<Membership> {
  const user = await requireUser();
  return checkMembership(user.id, workspaceId);
}

export async function requireOwner(workspaceId: string): Promise<Membership> {
  const user = await requireUser();
  return checkOwner(user.id, workspaceId);
}

// Whether a workspace with this id exists at all, read once per request. Pages ask it before sign-in
// comes up, so an address that is no workspace (a typo, /anything) is a 404 for a signed-out visitor
// too, instead of a sign-in page with no explanation. A real workspace still sends them to sign in,
// so an invite link works. Ids are long and random, so this tells nobody where a workspace is.
export const workspaceExists = async (workspaceId: string) => (await findWorkspaceRow(workspaceId)) !== null;

// For pages: not a member shows the same 404 as a workspace that doesn't exist,
// so workspace ids can't be probed.
export async function requireMembershipOr404(workspaceId: string): Promise<Membership> {
  return (await requireMemberPage(workspaceId)).membership;
}

// The same with the user, for the layout. Someone who was a member when an owner deleted the workspace
// knows it existed: their old link goes to the workspace list, which says what happened and, to an
// owner, offers to restore it.
export async function requireMemberPage(workspaceId: string) {
  // Signed in, the membership is asked for alongside the workspace row, which saves every page a wait.
  // Its answer is only used below, after the workspace is known to exist (checkMembership is cached).
  const early = await currentSession();
  if (early) checkMembership(early.user.id, workspaceId).catch(() => {});
  if (!(await workspaceExists(workspaceId))) {
    const session = await currentSession();
    if (session) await sendToDeletedNotice(session.user.id, workspaceId);
    notFound();
  }
  const user = await requireUser();
  try {
    return { user, membership: await checkMembership(user.id, workspaceId) };
  } catch (e) {
    if (e instanceof AuthzError) notFound();
    throw e;
  }
}
async function sendToDeletedNotice(userId: string, workspaceId: string): Promise<void> {
  const was = await prisma.membership.findFirst({ where: { userId, workspaceId, workspace: { deletedAt: { not: null } } }, select: { id: true } });
  if (!was) return;
  // From a company page, its id goes along: a note typed there and never logged is handed back.
  const company = (await headers()).get(REQUEST_PATH_HEADER)?.match(/\/companies\/([\w-]+)/)?.[1];
  redirect(`/workspaces?deleted=${encodeURIComponent(workspaceId)}${company && company !== "new" ? `&company=${company}` : ""}`);
}
