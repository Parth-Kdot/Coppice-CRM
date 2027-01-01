import { describe, expect, it } from "vitest";
import { withErrorPage } from "@/lib/mcp/authorize-error";

// A broken connection request opened in a browser lands on a page that says so (lib/mcp/authorize-error.ts).

const ask = (path: string, accept = "text/html,application/xhtml+xml") => new Request(`http://localhost:3000${path}`, { headers: { accept } });
const authorize = "/api/auth/oauth2/authorize?client_id=nope";
const json = (status: number) => Response.json({ error: "invalid_client" }, { status });
const to = (location: string) => new Response(null, { status: 302, headers: { location } });

describe("withErrorPage", () => {
  it("sends Better Auth's sign-in error and its raw JSON to the error page", async () => {
    for (const bad of [to("http://localhost:3000/signin?error=invalid_client&error_description=x"), to("/signin?error=invalid_redirect"), json(400), json(401)]) {
      const response = withErrorPage(ask(authorize), bad);
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("/oauth/error");
      expect(await response.text()).toBe("");
    }
  });

  it("says Coppice is busy when too many agents are being looked up, and keeps the retry time", () => {
    const response = withErrorPage(ask(authorize), new Response("{}", { status: 429, headers: { "retry-after": "60" } }));
    expect(response.headers.get("location")).toBe("/oauth/error?reason=busy");
    expect(response.headers.get("retry-after")).toBe("60");
  });

  it("leaves everything else as it is", () => {
    // A program reads the JSON; a good request goes on; other paths are not touched.
    for (const [request, response] of [
      [ask(authorize, "application/json"), json(400)],
      [ask(authorize), to("/oauth/consent?client_id=x")],
      [ask(authorize), to("https://claude.ai/callback?error=access_denied")],
      [ask("/api/auth/callback/google"), to("/signin?error=state_mismatch")],
      [ask("/api/auth/oauth2/userinfo"), json(401)],
    ] as const)
      expect(withErrorPage(request, response)).toBe(response);
  });
});
