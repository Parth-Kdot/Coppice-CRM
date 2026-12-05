import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

// The public pages, the same ones app/robots.ts lets search engines read. Everything else is
// behind sign-in and is left out.
export default function sitemap(): MetadataRoute.Sitemap {
  const at = (path: string) => new URL(path, siteUrl()).toString();
  return [
    { url: at("/"), changeFrequency: "weekly", priority: 1 },
    { url: at("/privacy"), changeFrequency: "monthly", priority: 0.5 },
    { url: at("/terms"), changeFrequency: "monthly", priority: 0.5 },
    { url: at("/agent"), changeFrequency: "monthly", priority: 0.5 },
  ];
}
