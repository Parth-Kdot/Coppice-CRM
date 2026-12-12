import type { MetadataRoute } from "next";

// The web app manifest: the name, colours and icons a phone uses when someone adds Coppice to their
// home screen. The icons are the Coppice stool on moss. The maskable pair keeps the stool inside
// the central safe circle so Android can crop it to any shape.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Coppice",
    short_name: "Coppice",
    description: "A shared sponsorship outreach pipeline for teams that turn over every year.",
    start_url: "/",
    display: "standalone",
    background_color: "#F6F1E6",
    theme_color: "#2F5233",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
