import { requireMcpAuth } from "@better-auth/mcp";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { APIError } from "better-auth/api";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth } from "@/lib/auth";
import { READ_SCOPE, WRITE_SCOPE, mcpResourceUrl } from "@/lib/mcp/config";
import { readCappedText, withBody } from "@/lib/mcp/body";
import { grantIsLive } from "@/lib/mcp/grant";
import { takeMcpCall } from "@/lib/mcp/rate-limit";
import { buildMcpServer } from "@/lib/mcp/server";
import type { McpPrincipal } from "@/lib/mcp/tools";

// POST /api/mcp, end to end:
// 1. requireMcpAuth (Better Auth's MCP plugin) checks the bearer token: signature against our own
//    keys, issuer, expiry, that it was issued for this MCP URL (the audience), that it carries an
//    azp claim (the client the token was issued to), and that it carries coppice:read. A session
//    JWT signed with the same key has no azp, so it never reaches the handler below. Anything
//    else gets a 401 or 403 with the WWW-Authenticate challenge MCP clients use to start or step
//    up sign-in. No token logic is written here.
// 2. The MCP SDK serves the request statelessly: a fresh server per request, nothing kept between
//    requests (no MCP sessions), so it works on Vercel's short-lived functions. Clients on the
//    current protocol (2026-07-28) are served directly; older clients (2025 protocol) get the SDK's
//    stateless fallback, which answers each POST on its own and refuses session GET/DELETE.
// 3. The grant behind the token must still stand: the person's consent for that assistant, and for
//    a token with offline_access a live refresh token (lib/mcp/grant.ts). A revoked or stolen
//    grant stops working at once instead of when its JWT expires.
// 4. Each tool then checks membership and the workspace's MCP switch (lib/mcp/tools.ts).

// Tool arguments are small; 64 KB is plenty and keeps a flood of large bodies cheap to refuse.
const BODY_LIMIT = 64 * 1024;

const mcp = createMcpHandler(({ authInfo }) => buildMcpServer(principalFrom(authInfo?.extra)), {
  legacy: "stateless",
  // One JSON reply per request; nothing streams, so nothing is held open on the server.
  responseMode: "json",
  maxRequestBodySize: BODY_LIMIT,
});

type Extra = { userId?: unknown; clientId?: unknown; scopes?: unknown } | undefined;
function principalFrom(extra: Extra): McpPrincipal {
  // Only ever set by the verified-token step below, so a missing value is a bug, not a client error.
  if (typeof extra?.userId !== "string" || typeof extra.clientId !== "string" || !Array.isArray(extra.scopes)) {
    throw new Error("MCP request reached the server without a verified token.");
  }
  return { userId: extra.userId, clientId: extra.clientId, scopes: new Set(extra.scopes as string[]) };
}

// requireMcpAuth (Better Auth 1.7.12 and later) refuses a token without an azp claim before the
// handler runs, which is what keeps a session JWT out. This only narrows the claims' types. A
// missing or non-string value here means that check did not run, so it fails closed with an error
// (a 500 that should never happen) instead of looking up a grant with no client filter.
function verifiedPrincipal(claims: { sub?: unknown; azp?: unknown }): { userId: string; clientId: string } {
  if (typeof claims.sub !== "string" || typeof claims.azp !== "string") {
    throw new Error("MCP request reached the handler without a verified assistant token.");
  }
  return { userId: claims.sub, clientId: claims.azp };
}

const rpcError = (status: number, code: number, message: string) => Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status });
const unauthorized = () => rpcError(401, -32001, "This token can't be used with Coppice.");

// A grant that was revoked: a 401 with the challenge the plugin sends for a missing token (built by
// the plugin's own helper: resource_metadata and scope), plus RFC 6750's error="invalid_token", so
// the assistant knows the token it sent is dead and asks the person to connect again instead of
// failing for the rest of the hour. The grant check has already deleted the grant's leftover
// refresh tokens (lib/mcp/grant.ts), so the assistant's refresh gets invalid_grant and its SDK
// goes on to a fresh sign-in.
const CHALLENGE_SCOPES = [READ_SCOPE, WRITE_SCOPE];
const REVOKED_MESSAGE = "This connection to Coppice was revoked. Connect your assistant again.";
function revoked(): Response {
  const challenge = createResourceServerChallenge(new APIError("UNAUTHORIZED", { message: REVOKED_MESSAGE }), mcpResourceUrl(), {
    challengeScopes: CHALLENGE_SCOPES,
  });
  if (!challenge) return unauthorized();
  const headers = new Headers(challenge.headers);
  const bearer = headers.get("WWW-Authenticate");
  if (bearer?.startsWith("Bearer ")) {
    headers.set("WWW-Authenticate", `Bearer error="invalid_token", error_description="${REVOKED_MESSAGE}", ${bearer.slice("Bearer ".length)}`);
  }
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: challenge.message }, id: null }), { status: 401, headers });
}

// One message per request. The 2025-03-26 protocol allowed a JSON array of up to 100 messages in
// one POST, which would run 100 tool calls for the price of one request; no current client sends
// batches, so they are refused before the SDK sees them.
async function singleMessage(request: Request): Promise<{ request: Request; body: string } | Response> {
  const body = await readCappedText(request, BODY_LIMIT);
  if (body === null) return rpcError(413, -32600, "The request is too large. A request can be at most 64 KB. If it holds CSV text, split the file and send each part.");
  if (body.trimStart().startsWith("[")) return rpcError(400, -32600, "Batch requests are not supported. Send one message per request.");
  return { request: withBody(request, body), body };
}

// subscriptions/listen asks for a stream of change notices. Coppice has none to send, so the SDK
// acknowledges it and ends it at once (the capabilities in lib/mcp/server.ts). Some agents open it
// again as soon as it ends, so after a few a minute the answer is a 429 that says how long to wait.
// The text check first keeps every other message from being parsed twice.
function opensListenStream(body: string): boolean {
  if (!body.includes("subscriptions/listen")) return false;
  try {
    return JSON.parse(body).method === "subscriptions/listen";
  } catch {
    return false;
  }
}

async function refuseListenLoop(userId: string): Promise<Response | null> {
  const taken = await takeMcpCall(userId, "listen");
  if (taken.ok) return null;
  const response = rpcError(429, -32000, "Coppice sends no change notices, so there is nothing to listen for. Call tools directly.");
  response.headers.set("Retry-After", String(taken.retryAfterSeconds));
  return response;
}

export const handleMcpRequest = requireMcpAuth(
  auth,
  async (request, claims) => {
    const { userId, clientId } = verifiedPrincipal(claims);
    const scopes = typeof claims.scope === "string" ? claims.scope.split(" ") : [];
    if (!(await grantIsLive(clientId, userId, scopes))) return revoked();
    const single = await singleMessage(request);
    if (single instanceof Response) return single;
    if (opensListenStream(single.body)) {
      const refused = await refuseListenLoop(userId);
      if (refused) return refused;
    }
    return mcp.fetch(single.request, {
      authInfo: {
        token: "",
        clientId,
        scopes,
        expiresAt: claims.exp,
        resource: new URL(mcpResourceUrl()),
        extra: { userId, clientId, scopes },
      },
    });
  },
  // Every call needs coppice:read; a client with no token is told to ask for read and write, and the
  // consent page shows the person exactly that.
  { resource: mcpResourceUrl(), requiredScopes: [READ_SCOPE], challengeScopes: CHALLENGE_SCOPES },
);
