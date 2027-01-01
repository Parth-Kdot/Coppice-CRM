import Link from "next/link";
import type { ReactNode } from "react";
import { AGENT_ICON_PATHS } from "@/components/landing/agent-icons";
import { AGENT_SKILLS } from "@/lib/agent/catalog";
import { codeModeCost } from "@/lib/agent/code-mode";
import { MCP_LIMITS } from "@/lib/mcp/rate-limit";
import { CopyButton, CopyField } from "./copy-field";

// "Connect your agents" in Settings: open on the page, right under Members, for officers and owners
// alike, so nobody has to dig for it. Everything about outside agents (Claude, ChatGPT, Cursor and
// the like, over MCP) lives in this one section: the owner's switch at the top (`control`), the
// address to paste, a tile for each common client with its steps and its own Copy, a short example
// of what asking looks like, then agent access and activity (`access`: your connected agents, what
// agents changed) and the deeper part (agent mode, skills, Code Mode, the guardrails), each folded.
// Coppice's own AI is a separate section further down (AI features).
//
// In a try-it copy nothing here connects: the address and steps are shown so a visitor sees how it
// works, with a note that their own workspace is where it happens and the way to start one.

const SKILL_COUNT: Record<number, string> = { 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six" };

export type AgentsStatus = "on" | "off" | "demo";

const PILL: Record<AgentsStatus, string> = { on: "On for this club", off: "Off", demo: "Demo" };

type Client = { key: string; name: string; mark: string; steps: string[]; copy: { value: string; label: string; button: string }; command?: string };

const clients = (address: string): Client[] => {
  const command = `claude mcp add --transport http coppice ${address}`;
  const addressCopy = { value: address, label: "Connector address", button: "Copy address" };
  return [
    { key: "claude", name: "Claude", mark: AGENT_ICON_PATHS.claude, steps: ["Settings, then Connectors", "Add custom connector", "Paste the address"], copy: addressCopy },
    {
      key: "chatgpt",
      name: "ChatGPT",
      mark: AGENT_ICON_PATHS.chatgpt,
      steps: ["Settings, then Apps and Connectors", "Create", "Paste it as the MCP server URL"],
      copy: addressCopy,
    },
    {
      key: "cursor",
      name: "Cursor",
      mark: AGENT_ICON_PATHS.cursor,
      steps: ["Settings, then MCP", "Add new MCP server", "Streamable HTTP, paste the address"],
      copy: addressCopy,
    },
    {
      key: "claude-code",
      name: "Claude Code",
      mark: AGENT_ICON_PATHS.claude,
      steps: ["Run this in your terminal"],
      copy: { value: command, label: "Claude Code command", button: "Copy command" },
      command,
    },
  ];
};

// A command split where a person would break it: after the words, and after each "/" of the address,
// so it wraps inside its box at any width and never hides behind a scroll.
function Command({ text }: { text: string }) {
  const parts = text.split(/(?<=\s)|(?<=\/)/);
  return (
    <code className="lg-agents-command">
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && <wbr />}
        </span>
      ))}
    </code>
  );
}

function Mark({ path }: { path: string }) {
  return (
    <svg className="lg-agents-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <path d={path} fill="currentColor" />
    </svg>
  );
}

// The token comparison drawn as two bars on one scale, each named on its left and counted on its
// right: every tool, and Code Mode's two. SVG widths, so no inline style is needed.
function TokenBars({ all, code, tools, percent }: { all: number; code: number; tools: number; percent: number }) {
  const scale = 300;
  const rows = [
    { name: `All ${tools} tools`, tokens: all, width: scale, cls: "lg-agents-bar-all" },
    { name: "Code Mode", tokens: code, width: Math.max(4, Math.round((code / all) * scale)), cls: "lg-agents-bar-code" },
  ];
  return (
    <div className="lg-agents-tokens">
      <p className="lg-agents-tokens-big">
        {percent}% <span>less context</span>
      </p>
      <div className="lg-agents-barrows" role="img" aria-label={rows.map((r) => `${r.name}: about ${r.tokens.toLocaleString("en-US")} tokens`).join(". ")}>
        {rows.map((r) => (
          <div key={r.name} className="lg-agents-barrow" aria-hidden="true">
            <span className="lg-agents-barname">{r.name}</span>
            <svg className="lg-agents-bar" viewBox={`0 0 ${scale} 16`} preserveAspectRatio="none" focusable="false">
              <rect x="0" y="0" width={r.width} height="16" rx="2" className={r.cls} />
            </svg>
            <span className="lg-agents-barval">about {r.tokens.toLocaleString("en-US")} tokens</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConnectAgents({
  address,
  status,
  isOwner,
  control,
  access,
  accessHint,
}: {
  address: string;
  status: AgentsStatus;
  isOwner: boolean;
  // The owner's switch for agents in this workspace (null for officers, who see the status pill).
  control: ReactNode;
  // Agent access and activity, folded at the end of the section, with its one-line hint.
  access: ReactNode;
  accessHint: string;
}) {
  const cost = codeModeCost();
  return (
    <section className="lg-agents lg-setcard" id="agents" aria-labelledby="set-agents" data-tour="connect-agents">
      <div className="lg-agents-head">
        <h2 id="set-agents" className="lg-h2 lg-set-h2">
          Connect your agents
        </h2>
        {!control && (
          <span className="lg-agents-pill" data-status={status}>
            {PILL[status]}
          </span>
        )}
      </div>
      <p className="lg-agents-lead">
        Ask Claude, ChatGPT or Cursor about your sponsors and let it do the busywork here. It works with your permissions, claims a company
        before it logs anything, and every change it makes carries its name.
      </p>
      {control && <div className="lg-agents-switch">{control}</div>}

      {status === "demo" ? (
        <div className="lg-agents-note" role="note">
          <p>Connecting is switched off in the demo, since nothing here is kept. In your own workspace it takes about a minute.</p>
          <Link href="/signin" className="lg-btn lg-btn-sm lg-btn-primary">
            Sign in with Google to connect yours
          </Link>
        </div>
      ) : status === "off" && !isOwner ? (
        <div className="lg-agents-note" role="note">
          <p>
            Agents are off for this club. <strong>Ask an owner</strong> to turn them on, then connect with the steps below.
          </p>
        </div>
      ) : null}

      <div className="lg-agents-body">
        <div className="lg-agents-steps">
          <div className="lg-agents-step">
            <p className="lg-agents-steplabel">
              <span className="lg-agents-num" aria-hidden="true">
                1
              </span>
              Copy the connector address
            </p>
            <CopyField value={address} label="Connector address" dataTour="agents-copy" />
          </div>
          <div className="lg-agents-step">
            <p className="lg-agents-steplabel">
              <span className="lg-agents-num" aria-hidden="true">
                2
              </span>
              Add it to your agent
            </p>
            <ul className="lg-agents-clients">
              {clients(address).map((client) => (
                <li key={client.key} className="lg-agents-client" data-wide={client.command ? true : undefined}>
                  <p className="lg-agents-client-name">
                    <Mark path={client.mark} />
                    {client.name}
                  </p>
                  <ol className="lg-agents-client-steps">
                    {client.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  {client.command && <Command text={client.command} />}
                  <CopyButton value={client.copy.value} label={client.copy.label} className="lg-agents-client-copy">
                    {client.copy.button}
                  </CopyButton>
                </li>
              ))}
            </ul>
          </div>
          <div className="lg-agents-step">
            <p className="lg-agents-steplabel">
              <span className="lg-agents-num" aria-hidden="true">
                3
              </span>
              Sign in and approve
            </p>
            <p className="lg-agents-text">
              Sign in with the same Google account you use here. Coppice shows what the agent asks for, read only or read and change, and you
              allow it or deny it. There is no API key to paste.
            </p>
          </div>
        </div>

        {/* What it looks like once connected: one question and the kind of answer that comes back. */}
        <figure className="lg-agents-example" aria-labelledby="agents-example-cap">
          <figcaption id="agents-example-cap" className="lg-agents-example-cap">
            Then just ask <span className="lg-muted">(an example, with made-up companies)</span>
          </figcaption>
          <p className="lg-agents-ask">What&apos;s due this week?</p>
          <div className="lg-agents-reply">
            <p className="lg-agents-reply-tool">Checked the Coppice follow-up queue</p>
            <p>Three follow-ups are due:</p>
            <ul>
              <li>
                <strong>Voltline Motors</strong>, follow-up overdue. You claimed it.
              </li>
              <li>
                <strong>Halvorsen Robotics</strong>, follow-up due Friday. Riley has it.
              </li>
              <li>
                <strong>Thornbury Steel Supply</strong> replied, and nobody holds it yet.
              </li>
            </ul>
            <p>Want me to draft the Voltline Motors follow-up?</p>
          </div>
        </figure>
      </div>

      <details className="lg-agents-more lg-agents-accessdisc" id="mcp" data-tour="mcp">
        <summary>
          <span className="lg-agents-more-title">Agent access and activity</span>
          <span className="lg-agents-more-hint">{accessHint}</span>
        </summary>
        {access}
      </details>

      <details className="lg-agents-more" data-tour="agents-more">
        <summary>
          <span className="lg-agents-more-title">How it works under the hood</span>
          <span className="lg-agents-more-hint">Agent mode, skills, Code Mode and the guardrails</span>
        </summary>
        <div className="lg-agents-facts">
          <div className="lg-agents-fact">
            <h3>Agent mode</h3>
            <p>Every tool, written for agents instead of people. Point any agent here and it knows what Coppice can do before it connects.</p>
            <p className="lg-agents-paths">
              <Link href="/agent" className="lg-agents-path">
                /agent
              </Link>
              <a href="/agent.json" className="lg-agents-path">
                /agent.json
              </a>
              <a href="/llms.txt" className="lg-agents-path">
                /llms.txt
              </a>
            </p>
          </div>
          <div className="lg-agents-fact">
            <h3>Agent skills</h3>
            <p>
              {SKILL_COUNT[AGENT_SKILLS.length] ?? AGENT_SKILLS.length} ready-made skills teach an agent your club&apos;s rules: connecting, a weekly
              outreach run, importing an old tracker and the year-end handover.
            </p>
            <p className="lg-agents-paths">
              <a href="/skills/index.txt" className="lg-agents-path">
                /skills
              </a>
            </p>
          </div>
          <div className="lg-agents-fact lg-agents-fact-wide">
            <h3>Code Mode</h3>
            <p>
              Instead of loading all {cost.tools} tools before it does anything, the agent loads two, search_tools and call_tool, looks up the
              tool it needs when it needs it, and runs it with the same checks.
            </p>
            <TokenBars all={cost.allTokens} code={cost.codeModeTokens} tools={cost.tools} percent={cost.percentSaved} />
          </div>
          <div className="lg-agents-fact lg-agents-fact-wide">
            <h3>Guardrails</h3>
            <p>
              An agent can do what you can do and nothing more. It can&apos;t use Coppice&apos;s AI features, so it never spends your AI credits.
              It can&apos;t change members, roles, invitations, the claim window or the AI settings. Permanent deletes need your yes in the chat, and
              each person gets {MCP_LIMITS.read} reads and {MCP_LIMITS.action} changes a minute.
            </p>
          </div>
        </div>
        <p className="lg-agents-motto">Built for agents. Answerable to people.</p>
      </details>
    </section>
  );
}
