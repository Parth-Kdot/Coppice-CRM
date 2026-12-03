import type { MetadataRoute } from "next";

// Search engines may read the public pages: the landing page, Privacy and Terms (and the share
// image). Everything else is behind sign-in, so it is off limits.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/privacy", "/terms", "/opengraph-image"],
      disallow: "/",
    },
  };
}
