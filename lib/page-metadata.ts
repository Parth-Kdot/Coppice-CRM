import type { Metadata } from "next";

// What a search result, a browser tab and a shared link say about a public page. A page that sets
// openGraph replaces the whole object, so every page gets all of it from here.
export const SITE_TITLE = "Coppice | Sponsorship outreach tracker for student clubs";
export const SITE_DESCRIPTION =
  "A free shared tracker for student clubs that ask companies for sponsorship. One officer claims each company, follow-ups come back on their date, and the history stays when the board changes.";

export function shareMetadata(title: string, description: string, path: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", siteName: "Coppice", title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}

// A public page under the landing page: its tab reads "Privacy | Coppice" (app/layout.tsx).
export function publicPageMetadata(title: string, description: string, path: string): Metadata {
  return { title, description, alternates: { canonical: path }, ...shareMetadata(`${title} | Coppice`, description, path) };
}
