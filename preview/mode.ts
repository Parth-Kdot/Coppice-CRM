// The review preview: the real app with everything that changed outlined in red. It lives on its own
// branch and is only ever deployed as a Vercel preview, never to production.
//
// On only when REVIEW_MODE=1 and the server is a Vercel preview or is not on Vercel at all (someone's
// own machine). Production on Vercel always has VERCEL_ENV=production, so the variable alone can't
// switch it on there.
export function reviewMode(): boolean {
  if (process.env.REVIEW_MODE !== "1") return false;
  return process.env.VERCEL_ENV === "preview" || (!process.env.VERCEL && !process.env.VERCEL_ENV);
}

// The extra check for the routes that sign someone in. On Vercel, only a request sent to a preview's own
// address, so a preview that someone points the real domain at still opens nothing. Off Vercel, only a
// request sent to this machine.
export function mayOpenClubs(request: Request): boolean {
  if (!reviewMode()) return false;
  const host = request.headers.get("host") ?? "";
  if (process.env.VERCEL_ENV === "preview") return host.endsWith(".vercel.app") && host !== process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}
