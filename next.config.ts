import type { NextConfig } from "next";
import { canonicalHostRedirects } from "./lib/canonical-host";
import { apiContentSecurityPolicy, securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  // Don't advertise the framework in an X-Powered-By header.
  poweredByHeader: false,
  experimental: {
    // How long (seconds) the browser's router keeps a page after showing it, and after loading it
    // ahead for a link someone pointed at (components/ledger/hover-link.tsx), so going between tabs is
    // instant. Anything the person changes drops every kept page at once (revalidatePath in the
    // actions), and the pages that show claims check their own age (components/ledger/freshness.tsx).
    staleTimes: { dynamic: 30, static: 60 },
    // CSV import sends a file of up to 3 MB with each step (lib/validation.ts IMPORT_MAX_BYTES).
    // The default limit is 1 MB; Vercel's own request limit is 4.5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // The old Vercel address sends everyone to the real domain once CANONICAL_HOST is set, so a
  // Google sign-in always starts and ends on the same host (lib/canonical-host.ts).
  async redirects() {
    return [
      ...canonicalHostRedirects(process.env.CANONICAL_HOST),
      // Settings and /agent name the folder of skills; its list is this file.
      { source: "/skills", destination: "/skills/index.txt", permanent: false },
    ];
  },
  async headers() {
    // The launch video, its captions and the app icons keep one address when their contents change, so a
    // browser asks again after an hour (for a day more it shows its copy while it asks). The landing
    // page's pictures have hashed addresses instead (components/landing/copy.ts).
    const publicFiles = [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }];
    // A page's Content-Security-Policy is set per request in proxy.ts (it needs a fresh nonce).
    return [
      { source: "/:path*", headers: securityHeaders },
      // Pictures and video of the landing page: kept a day, then refreshed behind the scenes.
      ...["/landing/:path*", "/video/:path*", "/icons/:path*"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      })),
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: apiContentSecurityPolicy }] },
      { source: "/video/:path*", headers: publicFiles },
      { source: "/icons/:path*", headers: publicFiles },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
