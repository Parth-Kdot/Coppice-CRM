import type { Metadata } from "next";

// What a search result, a browser tab and a shared link say about a public page. A page that sets
// openGraph replaces the whole object, so every page gets all of it from here.
export const SITE_TITLE = "Coppice | Sponsorship outreach tracker for student clubs";
export const SITE_DESCRIPTION =
  "A free shared tracker for student clubs that ask companies for sponsorship. One officer claims each company, follow-ups come back on their date, and the history stays when the board changes.";

// The share image (app/opengraph-image.png), named here because a page's own openGraph drops the
// one Next.js would add.
const SHARE_IMAGE = {
  url: "/opengraph-image.png",
  width: 1200,
  height: 630,
  alt: "Coppice: New board, same roots. A shared sponsorship outreach pipeline for teams that turn over every year.",
};

export function shareMetadata(title: string, description: string, path: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", siteName: "Coppice", title, description, url: path, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE_IMAGE] },
  };
}

// A public page under the landing page: its tab reads "Privacy | Coppice" (app/layout.tsx).
export function publicPageMetadata(title: string, description: string, path: string): Metadata {
  return { title, description, alternates: { canonical: path }, ...shareMetadata(`${title} | Coppice`, description, path) };
}
