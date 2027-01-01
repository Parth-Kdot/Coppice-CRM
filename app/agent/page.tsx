import type { Metadata, Viewport } from "next";
import { agentCatalog } from "@/lib/agent/catalog";
import { publicPageMetadata } from "@/lib/page-metadata";
import { AgentView } from "@/components/agent/agent-view";

// Agent mode: the whole site with the interface stripped away, leaving what an AI agent needs to
// use Coppice: where to connect, how to sign in, and every tool with what it does and what it
// takes. Public, because it describes capabilities only and holds no data. The same content is at
// /agent.json (with input schemas) and /llms.txt.

export const metadata: Metadata = {
  ...publicPageMetadata("Agent mode", "Every Coppice capability an AI agent can use, with how to connect. Also at /agent.json and /llms.txt.", "/agent"),
  alternates: { canonical: "/agent", types: { "application/json": "/agent.json", "text/plain": "/llms.txt" } },
};

export const viewport: Viewport = { themeColor: "#050505", colorScheme: "dark" };

export default function AgentModePage() {
  return <AgentView catalog={agentCatalog()} />;
}
