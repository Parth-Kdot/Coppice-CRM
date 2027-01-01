// Whether a browser request to one of the app's own routes came from this site. Server actions get
// this check from Next.js; a route has to make it itself, before anything is read. The browser's
// Sec-Fetch-Site (when it sends one) must say same-origin, and the Origin must be this site's own:
// the request's own origin, or the host the request was sent to (behind Vercel's proxy the two can
// differ).
export function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  if (origin === new URL(request.url).origin) return true;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const sentTo = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return sentTo !== null && host === sentTo;
}
