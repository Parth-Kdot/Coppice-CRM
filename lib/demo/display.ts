// How a demo copy's made-up people look on screen. Pure, so client components can use it too.
//
// A demo user's stored address ends with DEMO_EMAIL_DOMAIN (.invalid can never be a real address),
// which is how copies are found and deleted (lib/demo/create.ts). On screen that reads like
// plumbing ("visitor-x7k2@demo.coppice.invalid"), so every place that shows a member's address
// shows a made-up club address in its place, built from the person's name, the same everywhere.
// Display only: the stored address and the session never change.

export const DEMO_EMAIL_DOMAIN = "@demo.coppice.invalid";

export const isDemoEmail = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);

// "Taylor Brooks" is taylor.brooks@northfield.example.edu (example.edu can never receive mail).
export function demoDisplayEmail(name: string): string {
  const parts = name.trim().toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  return `${parts.join(".") || "member"}@northfield.example.edu`;
}

// The address to show for a person: their own, or the made-up club address for a demo user.
export function shownEmail(name: string, email: string): string;
export function shownEmail(name: string, email: string | null | undefined): string | null;
export function shownEmail(name: string, email: string | null | undefined): string | null {
  if (!email) return null;
  return isDemoEmail(email) ? demoDisplayEmail(name) : email;
}
