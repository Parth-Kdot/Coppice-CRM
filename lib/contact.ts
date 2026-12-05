// Where people write to Coppice: to ask for a new workspace, and to ask for their
// data to be deleted. The owner can change this address here and every page picks it up.
// Coppice never sends email itself; these are plain mailto links that open the visitor's own mail app.
export const WORKSPACE_REQUEST_EMAIL = "parth6a1@gmail.com";

function mailto(subject: string, body: string): string {
  return `mailto:${WORKSPACE_REQUEST_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// A president or chair asking for a workspace for their club. The body is a short form to fill in.
// `email` is the Google account they signed in with, when we know it.
export function workspaceRequestHref(email?: string): string {
  const body = [
    "Hi! I'd like a Coppice workspace for my club.",
    "",
    "Club name: ",
    "School: ",
    `Google email I'll sign in with: ${email ?? ""}`,
    "My role in the club: ",
    "About how many officers will use it: ",
    "",
    "Thanks!",
  ].join("\n");
  return mailto("Coppice workspace request", body);
}

// Someone asking for their account or their workspace's data to be deleted.
export function deletionRequestHref(): string {
  const body = [
    "Hi! Please delete my Coppice data.",
    "",
    "Google email I sign in with: ",
    "What to delete (my account, or a whole workspace I own): ",
    "Workspace name, if any: ",
  ].join("\n");
  return mailto("Coppice data deletion request", body);
}

// A plain "write to us" link, for the footer.
export function contactHref(): string {
  return `mailto:${WORKSPACE_REQUEST_EMAIL}?subject=${encodeURIComponent("A question about Coppice")}`;
}
