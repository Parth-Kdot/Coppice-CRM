import { describe, expect, it } from "vitest";
import { agentCatalog, agentCatalogText } from "@/lib/agent/catalog";
import { buildMcpServer } from "@/lib/mcp/server";
import { GET as getJson } from "@/app/agent.json/route";
import { GET as getText } from "@/app/llms.txt/route";

// Agent mode lists what the MCP server can do. It must match the live server exactly and carry no
// data: it is public, and it never touches the database.
describe("agent mode catalog", () => {
  const catalog = agentCatalog();
  const names = catalog.groups.flatMap((g) => g.tools.map((t) => t.name));

  it("lists exactly the tools the live MCP server registers, once each", () => {
    const server = buildMcpServer({ userId: "u", clientId: "c", scopes: new Set() });
    const live = Object.keys(Reflect.get(server, "_registeredTools") as Record<string, unknown>);
    expect(live.length).toBeGreaterThan(10);
    expect([...names].sort()).toEqual([...live].sort());
    expect(new Set(names).size).toBe(names.length);
    expect(catalog.toolCount).toBe(names.length);
  });

  it("marks reads, writes and destructive tools from the server's own hints", () => {
    const all = catalog.groups.flatMap((g) => g.tools);
    const tool = (name: string) => all.find((t) => t.name === name);
    expect(tool("list_workspaces")?.access).toBe("read");
    expect(tool("log_outreach")?.access).toBe("write");
    expect(all.some((t) => t.destructive && t.access === "write")).toBe(true);
    expect(all.every((t) => t.description.length > 20)).toBe(true);
    expect(all.every((t) => typeof t.inputSchema === "object" && t.inputSchema !== null)).toBe(true);
  });

  it("points at the MCP endpoint and its OAuth metadata, and names both scopes", () => {
    expect(catalog.mcp.endpoint).toMatch(/\/api\/mcp$/);
    expect(catalog.mcp.auth.protectedResourceMetadata).toMatch(/\/\.well-known\/oauth-protected-resource$/);
    expect(catalog.mcp.auth.scopes.map((s) => s.scope)).toEqual(["coppice:read", "coppice:write"]);
  });

  it("serves the same catalog as JSON and as llms.txt text, readable from any origin", async () => {
    const json = getJson();
    expect(json.headers.get("access-control-allow-origin")).toBe("*");
    expect((await json.json()).toolCount).toBe(catalog.toolCount);
    const text = getText();
    expect(text.headers.get("content-type")).toMatch(/^text\/plain/);
    const body = await text.text();
    expect(body).toBe(agentCatalogText());
    for (const name of names) expect(body).toContain(`- ${name} (`);
  });

  it("holds no secrets or environment values beyond the public site address", () => {
    const body = JSON.stringify(catalog);
    for (const key of ["BETTER_AUTH_SECRET", "DATABASE_URL", "GEMINI_API_KEY", "GROQ_API_KEY", "CRON_SECRET", "GOOGLE_CLIENT_SECRET"]) {
      const value = process.env[key];
      if (value && value.length > 6) expect(body).not.toContain(value);
    }
    expect(body).not.toMatch(/postgres(ql)?:\/\//);
  });
});
