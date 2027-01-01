import type { NextConfig } from "next";
import { canonicalHostRedirects } from "./lib/canonical-host";
import { apiContentSecurityPolicy, securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  // Don't advertise the framework in an X-Powered-By header.
  poweredByHeader: false,
  experimental: {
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
    // A page's Content-Security-Policy is set per request in proxy.ts (it needs a fresh nonce).
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: apiContentSecurityPolicy }] },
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
