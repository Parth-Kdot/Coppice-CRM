import { NextResponse, type NextRequest } from "next/server";
import { couldExist } from "@/lib/known-address";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { contentSecurityPolicy, createNonce } from "@/lib/security-headers";

// Runs before every page request (Next.js 16's replacement for middleware). It creates a fresh
// nonce and sends the Content-Security-Policy. Next.js reads the policy from the request headers
// and stamps the nonce onto every script it renders, which is why pages must render per request
// (app/layout.tsx makes sure of that).
export function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy({
    nonce: createNonce(),
    isDev: process.env.NODE_ENV === "development",
    isHttps: request.nextUrl.protocol === "https:",
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  // The page's own path and query, so requireUser can send a signed-out visitor back here after
  // sign-in. Set on every request, so a value the browser sent is always replaced.
  requestHeaders.set(REQUEST_PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);

  // An address that leads nowhere shows the not-found page with a real 404 status.
  const response = couldExist(request.nextUrl.pathname)
    ? NextResponse.next({ request: { headers: requestHeaders } })
    : NextResponse.rewrite(new URL("/missing", request.url), { status: 404, request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not /api/ routes, static files, images or the favicon, which run no scripts.
      source: "/((?!api/|_next/static|_next/image|favicon.ico).*)",
      // Router prefetches (Next.js's own header) don't render a page, so they don't need a nonce.
      // A browser prefetch (Purpose: prefetch) can be shown as the page itself, so it gets the policy.
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
