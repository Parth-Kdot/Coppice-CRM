import { agentCatalog } from "@/lib/agent/catalog";

// What Code Mode saves an assistant, measured from the live tool list (lib/agent/catalog.ts reads
// the same register functions the MCP server uses), so the numbers on the Settings page can't drift
// from the server. Tokens are estimated at four characters each, the usual rule of thumb for
// English text and JSON, from what tools/list sends per tool: name, title, description and input
// schema. Rounded, because the exact count depends on the assistant's own tokenizer.

const CODE_MODE_TOOLS = new Set(["search_tools", "call_tool"]);
const CHARS_PER_TOKEN = 4;

export type CodeModeCost = {
  // Every tool an assistant can call, Code Mode's two included.
  tools: number;
  // Roughly how many tokens loading every tool costs, and loading only Code Mode's two.
  allTokens: number;
  codeModeTokens: number;
  // How much smaller Code Mode's start is, as a whole percentage.
  percentSaved: number;
};

let cached: CodeModeCost | null = null;

const listed = (tools: { name: string; title: string; description: string; inputSchema: unknown }[]) =>
  JSON.stringify(tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema }))).length / CHARS_PER_TOKEN;

const roundTo = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);

export function codeModeCost(): CodeModeCost {
  if (cached) return cached;
  const all = agentCatalog().groups.flatMap((group) => group.tools);
  const allRaw = listed(all);
  const codeRaw = listed(all.filter((tool) => CODE_MODE_TOOLS.has(tool.name)));
  cached = {
    tools: all.length,
    allTokens: roundTo(allRaw, 1000),
    codeModeTokens: roundTo(codeRaw, 50),
    percentSaved: Math.floor((1 - codeRaw / allRaw) * 100),
  };
  return cached;
}
