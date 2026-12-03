import { agentCatalogText } from "@/lib/agent/catalog";

// Agent mode as plain text, in the llms.txt style, for agents that read a site's /llms.txt first.
export function GET() {
  return new Response(agentCatalogText(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
