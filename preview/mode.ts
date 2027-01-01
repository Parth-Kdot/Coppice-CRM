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

// The extra check for the routes that sign someone in: off Vercel, only a request sent to this machine.
export function mayOpenClubs(request: Request): boolean {
  if (!reviewMode()) return false;
  if (process.env.VERCEL_ENV === "preview") return true;
  const host = request.headers.get("host") ?? "";
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}
