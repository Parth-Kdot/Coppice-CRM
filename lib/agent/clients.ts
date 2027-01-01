// How to add Coppice to each agent, as Settings shows it (components/ledger/connect-agents.tsx). The
// steps follow each app's own instructions, read on 1 January 2027. Those screens get renamed often, so
// check the page beside each one before changing a step:
//   Claude      https://claude.com/docs/connectors/custom/add-unlisted
//   ChatGPT     https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
//   Cursor      https://docs.grok.com/build/agents-window/mcp/install-links.md (renamed Grok Build in December 2026)
//   Copilot     https://code.visualstudio.com/docs/copilot/customization/mcp-servers
//   Gemini      https://support.google.com/gemini/answer/17209137

export type AgentClient = {
  // Its mark in components/landing/agent-icons.ts.
  key: "claude" | "chatgpt" | "cursor" | "copilot" | "gemini" | "claude-code";
  name: string;
  steps: string[];
  // Which plans or accounts can do this, when not everyone can.
  note?: string;
  copy: { value: string; label: string; button: string };
  // A link that opens the app with Coppice filled in.
  open?: { href: string; label: string };
  // Shown in full above the Copy button: a command, or a block for a settings file.
  code?: string;
  // Takes the whole row.
  wide?: boolean;
};

// Cursor's link carries the server's settings as base64 JSON.
export const cursorLink = (address: string) =>
  `cursor://anysphere.cursor-deeplink/mcp/install?name=coppice&config=${encodeURIComponent(btoa(JSON.stringify({ url: address })))}`;

export function agentClients(address: string): AgentClient[] {
  const addressCopy = { value: address, label: "Connector address", button: "Copy address" };
  const json = JSON.stringify({ mcpServers: { coppice: { url: address } } }, null, 2);
  const command = `claude mcp add --transport http coppice ${address}`;
  return [
    {
      key: "claude",
      name: "Claude",
      steps: ["Open Customize, then Connectors", "Press Add custom connector (it can be under Add)", "Paste the address and name it Coppice", "Press Add, then Connect"],
      note: "On a Team or Enterprise plan, an owner adds it first in Organization settings. A Free plan holds one custom connector.",
      copy: addressCopy,
    },
    {
      key: "chatgpt",
      name: "ChatGPT",
      steps: [
        "On the web, open Plugins (chatgpt.com/plugins)",
        "Press the plus, then Add custom MCP server",
        "Name it Coppice, paste the address under Connection and pick OAuth",
        "Tick the risk warning, press Create as a plugin, then install it",
        "In a new chat, type @ and pick Coppice",
      ],
      note: "OpenAI offers this on Business, Enterprise and Edu plans, where an admin adds it. On Pro it can read but not make changes. If you don't see the button, your plan doesn't include it.",
      copy: addressCopy,
    },
    {
      key: "gemini",
      name: "Gemini",
      steps: [
        "On a computer, open gemini.google.com",
        "Open Settings, then Connected Apps (it can be under Personal Intelligence)",
        "Under Custom apps, press Add a custom app",
        "Paste the address and press Next",
        "In a chat, type @ and pick Coppice",
      ],
      note: "Google offers this to personal accounts in the US, 18 and over, in English, with history on. School and work accounts can't use it yet.",
      copy: addressCopy,
    },
    {
      key: "copilot",
      name: "GitHub Copilot in VS Code",
      steps: ["Open the Command Palette and run MCP: Add Server", "Pick HTTP and paste the address", "Name it coppice and pick Global", "Trust it and sign in when VS Code asks"],
      note: "On a Copilot Business or Enterprise plan, an admin has to allow MCP servers first.",
      copy: addressCopy,
    },
    {
      key: "cursor",
      name: "Cursor (now Grok Build)",
      steps: ["Press Add to Cursor and confirm in the app", "Sign in when it asks", "If the button does nothing, paste this into the file .cursor/mcp.json in your home folder and restart the app"],
      copy: { value: json, label: "Cursor settings", button: "Copy settings" },
      open: { href: cursorLink(address), label: "Add to Cursor" },
      code: json,
    },
    {
      key: "claude-code",
      name: "Claude Code",
      steps: ["Run this in your terminal", "Then run /mcp in Claude Code, pick coppice and sign in"],
      copy: { value: command, label: "Claude Code command", button: "Copy command" },
      code: command,
      wide: true,
    },
  ];
}
