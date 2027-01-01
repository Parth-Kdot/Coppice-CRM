import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { OAUTH_CORS_PATHS, preflight, withCors } from "@/lib/mcp/cors";
import { withErrorPage } from "@/lib/mcp/authorize-error";
import { readCappedText, withBody } from "@/lib/mcp/body";
import { AUTH_BODY_LIMIT, OAUTH_PATH_PREFIX, REGISTRATION_BODY_LIMIT, REGISTRATION_PATH } from "@/lib/mcp/oauth-limits";
import { withRetryAfter } from "@/lib/mcp/retry-after";

// Every /api/auth/* request (Google redirect, callback, session, sign-out) goes to Better Auth.
const handlers = toNextJsHandler(auth);

// A 429 under /api/auth/oauth2/ with no Retry-After gets one (lib/mcp/retry-after.ts), and a broken
// connection request opened in a browser gets a page (lib/mcp/authorize-error.ts).
export async function GET(request: Request) {
  return withErrorPage(request, withRetryAfter(request, await handlers.GET(request)));
}

// MCP clients that run in a browser call the OAuth token and registration endpoints from their own
// site, so those two answer with CORS headers (lib/mcp/cors.ts). Every other path is unchanged.
const needsCors = (request: Request) => OAUTH_CORS_PATHS.has(new URL(request.url).pathname);

// Every POST has its body capped before Better Auth reads it (lib/mcp/oauth-limits.ts). Starting a
// Google sign-in, registering an assistant and refreshing a token need no session, and Better Auth
// stores what they send: a sign-in keeps its return address and any extra data until it ends.
async function boundedBody(request: Request): Promise<Request | Response> {
  const path = new URL(request.url).pathname;
  const body = await readCappedText(request, path === REGISTRATION_PATH ? REGISTRATION_BODY_LIMIT : AUTH_BODY_LIMIT);
  if (body === null) {
    if (!path.startsWith(OAUTH_PATH_PREFIX)) return Response.json({ message: "The request is too large." }, { status: 413 });
    const error = path === REGISTRATION_PATH ? "invalid_client_metadata" : "invalid_request";
    return Response.json({ error, error_description: "The request is too large." }, { status: 413 });
  }
  return withBody(request, body);
}

export async function POST(request: Request) {
  const bounded = await boundedBody(request);
  const answered = bounded instanceof Response ? bounded : await handlers.POST(bounded);
  const response = withRetryAfter(request, answered);
  return needsCors(request) ? withCors(response) : response;
}

export function OPTIONS(request: Request) {
  if (needsCors(request)) return preflight("POST, OPTIONS");
  return new Response(null, { status: 204, headers: { Allow: "GET, POST, OPTIONS" } });
}
