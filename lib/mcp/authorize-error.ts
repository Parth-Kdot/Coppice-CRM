import { OAUTH_PATH_PREFIX } from "@/lib/mcp/oauth-limits";

// A broken connection request, in words a person can read. When the authorize address is opened in a
// browser with an unknown app, a wrong return address or a details document Coppice can't fetch,
// Better Auth either sends the person to /signin?error= (which sends a signed-in person on to their
// queue with nothing said) or shows raw JSON. Both become /oauth/error here. Anything that isn't a
// person's browser opening the page (no text/html in Accept) keeps the JSON answer it can read.
const AUTHORIZE_PATH = `${OAUTH_PATH_PREFIX}authorize`;
export const OAUTH_ERROR_PAGE = "/oauth/error";

export function withErrorPage(request: Request, response: Response): Response {
  const url = new URL(request.url);
  if (url.pathname !== AUTHORIZE_PATH) return response;
  const page = request.headers.get("accept")?.includes("text/html") ?? false;
  if (!failedSignIn(response, url) && !(page && response.status >= 400)) return response;
  const headers = new Headers(response.headers);
  for (const name of ["content-type", "content-length"]) headers.delete(name);
  // 429: too many agents are being looked up, which a wait fixes and a new request doesn't.
  headers.set("location", response.status === 429 ? `${OAUTH_ERROR_PAGE}?reason=busy` : OAUTH_ERROR_PAGE);
  return new Response(null, { status: 302, headers });
}

function failedSignIn(response: Response, from: URL): boolean {
  const location = response.headers.get("location");
  if (!location || response.status < 300 || response.status >= 400) return false;
  const to = new URL(location, from);
  return to.pathname === "/signin" && to.searchParams.has("error");
}
