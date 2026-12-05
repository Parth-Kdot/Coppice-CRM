// Where people write to Coppice: with a question, and to ask for their data to be deleted. The owner can change this address here and every page picks it up.
// Coppice never sends email itself; these are plain mailto links that open the visitor's own mail app.
export const CONTACT_EMAIL = "parth6a1@gmail.com";

function mailto(subject: string, body: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("A question about Coppice")}`;
}
