import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

// Search engines may read the public pages: the landing page, Privacy and Terms (and the share
// image), and agent mode (/agent, /agent.json and /llms.txt), which lists
// capabilities and no data, and the downloadable agent skills under /skills/. Everything else is
// behind sign-in, so it is off limits.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/privacy", "/terms", "/opengraph-image", "/agent$", "/agent.json", "/llms.txt", "/skills/", "/sitemap.xml"],
      disallow: "/",
    },
    sitemap: new URL("/sitemap.xml", siteUrl()).toString(),
  };
}
