import { agentCatalog } from "@/lib/agent/catalog";

// Agent mode as JSON: every MCP tool with its description, access, hints and input schema, and how
// to connect. Capabilities only, no data, so any site or agent may read it.
export function GET() {
  return Response.json(agentCatalog(), {
    headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
  });
}
