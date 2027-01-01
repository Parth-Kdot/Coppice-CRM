import { z } from "zod";
import { MCP_SCOPES, READ_SCOPE, scopeLabel, WRITE_SCOPE, appUrl, mcpResourceUrl } from "@/lib/mcp/config";
import { MCP_LIMITS } from "@/lib/mcp/rate-limit";
import { ALL_TOOL_GROUPS, MCP_INSTRUCTIONS, type ToolRegistry } from "@/lib/mcp/server";

// Agent mode: a plain description of what Coppice can do, for AI agents. It lists the MCP tools
// (read from the same register functions the live server uses, so it can't drift), how to connect
// and what each tool needs. It describes capabilities only. No workspace, company, person or count
// ever reaches it: nothing here touches the database, and no tool handler is ever called.

export type AgentTool = {
  name: string;
  title: string;
  description: string;
  access: "read" | "write";
  destructive: boolean;
  idempotent: boolean;
  inputSchema: unknown;
};

export type AgentGroup = { key: string; title: string; tools: AgentTool[] };

export type AgentCatalog = {
  name: string;
  summary: string;
  site: string;
  mcp: {
    endpoint: string;
    transport: string;
    auth: {
      type: string;
      protectedResourceMetadata: string;
      authorizationServerMetadata: string;
      scopes: { scope: string; grants: string }[];
      setup: string;
    };
    rateLimits: { readsPerMinute: number; changesPerMinute: number };
    rules: string;
  };
  groups: AgentGroup[];
  toolCount: number;
};

type ToolConfig = {
  title?: string;
  description?: string;
  inputSchema?: z.ZodType;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
};

// The register functions never use the principal until a tool runs, and nothing runs here. (Its
// type comes from the register functions, so nothing outside lib/mcp imports the tools module.)
const NOBODY: Parameters<(typeof ALL_TOOL_GROUPS)[number]["register"]>[1] = { userId: "", clientId: "", scopes: new Set() };

function inputSchemaOf(schema: z.ZodType | undefined): unknown {
  if (!schema) return { type: "object", properties: {} };
  try {
    return z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  } catch {
    return { type: "object" };
  }
}

function collectGroups(): AgentGroup[] {
  return ALL_TOOL_GROUPS.map((group) => {
    const found: AgentTool[] = [];
    const recorder = {
      registerTool(name: string, config: ToolConfig) {
        const hints = config.annotations ?? {};
        found.push({
          name,
          title: config.title ?? name,
          description: config.description ?? "",
          access: hints.readOnlyHint ? "read" : "write",
          destructive: Boolean(hints.destructiveHint),
          idempotent: Boolean(hints.idempotentHint),
          inputSchema: inputSchemaOf(config.inputSchema),
        });
        return undefined;
      },
    } as unknown as ToolRegistry;
    group.register(recorder, NOBODY);
    return { key: group.key, title: group.title, tools: found };
    // A group whose features are hidden has no tools.
  }).filter((group) => group.tools.length > 0);
}

// The agent skills in public/skills/. tests/agent-skills.test.ts checks this list against the
// folders and checks that every tool a skill names is a real tool.
export const AGENT_SKILLS = [
  { name: "connect-to-coppice", summary: "How to connect, the first calls, and the rules every agent follows." },
  { name: "weekly-outreach-run", summary: "Clear the follow-up queue: claim, draft from the best template, the person sends, then log." },
  { name: "import-a-tracker", summary: "Import an old sponsor sheet with a preview, a person deciding every duplicate." },
  { name: "board-handover", summary: "Year-end handoff for owners: departing members, handoff cards, next year's calendar, Time Capsule." },
] as const;

let cached: AgentCatalog | null = null;

export function agentCatalog(): AgentCatalog {
  if (cached) return cached;
  const groups = collectGroups();
  const site = appUrl();
  cached = {
    name: "Coppice",
    summary:
      "A shared sponsorship outreach tracker for student clubs. One officer claims a company before contacting it, a follow-up queue brings it back on its date, and the history stays when the board changes. Agents work through the MCP server below, as the person who connected them.",
    site,
    mcp: {
      endpoint: mcpResourceUrl(),
      transport: "Streamable HTTP, stateless JSON (POST only)",
      auth: {
        type: "OAuth 2.1 with PKCE. Clients register dynamically or with a Client ID Metadata Document. The bearer token is bound to the MCP endpoint",
        protectedResourceMetadata: new URL("/.well-known/oauth-protected-resource", site).toString(),
        authorizationServerMetadata: new URL("/.well-known/oauth-authorization-server", site).toString(),
        scopes: MCP_SCOPES.filter((scope) => scope === READ_SCOPE || scope === WRITE_SCOPE).map((scope) => ({
          scope,
          grants: scopeLabel(scope) ?? scope,
        })),
        setup:
          "A workspace owner turns on agents in Settings. The person then adds this endpoint to their MCP client and approves the consent page. Write tools without coppice:write get a 403 insufficient_scope step-up challenge.",
      },
      rateLimits: { readsPerMinute: MCP_LIMITS.read, changesPerMinute: MCP_LIMITS.action },
      rules: MCP_INSTRUCTIONS,
    },
    groups,
    toolCount: groups.reduce((sum, group) => sum + group.tools.length, 0),
  };
  return cached;
}

// The same catalog as plain text, in the llms.txt style: a title, a short summary, then sections.
export function agentCatalogText(): string {
  const c = agentCatalog();
  const lines = [
    `# ${c.name}`,
    "",
    `> ${c.summary}`,
    "",
    "## Connect",
    "",
    `- MCP endpoint: ${c.mcp.endpoint}`,
    `- Transport: ${c.mcp.transport}`,
    `- Auth: ${c.mcp.auth.type}`,
    `- Protected resource metadata: ${c.mcp.auth.protectedResourceMetadata}`,
    `- Authorization server metadata: ${c.mcp.auth.authorizationServerMetadata}`,
    ...c.mcp.auth.scopes.map((s) => `- Scope ${s.scope}: ${s.grants}`),
    `- Rate limits: ${c.mcp.rateLimits.readsPerMinute} reads and ${c.mcp.rateLimits.changesPerMinute} changes per minute per person`,
    `- Setup: ${c.mcp.auth.setup}`,
    `- Machine-readable catalog with input schemas: ${new URL("/agent.json", c.site).toString()}`,
    "",
    "## Rules",
    "",
    c.mcp.rules,
    "",
    "## Agent skills",
    "",
    "SKILL.md packages that teach an agent to use these tools the Coppice way. Download them into your agent's skills folder.",
    "",
    ...AGENT_SKILLS.map((s) => `- ${s.name}: ${new URL(`/skills/${s.name}/SKILL.md`, c.site).toString()} ${s.summary}`),
  ];
  for (const group of c.groups) {
    lines.push("", `## ${group.title}`, "");
    for (const tool of group.tools) {
      const flags = [tool.access, tool.destructive ? "destructive" : null].filter(Boolean).join(", ");
      lines.push(`- ${tool.name} (${flags}): ${tool.description}`);
    }
  }
  return lines.join("\n") + "\n";
}
