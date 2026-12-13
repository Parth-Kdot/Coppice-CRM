import Link from "next/link";
import { AGENT_SKILLS } from "@/lib/agent/catalog";
import { codeModeCost } from "@/lib/agent/code-mode";
import { MCP_LIMITS } from "@/lib/mcp/rate-limit";
import { CopyField } from "./copy-field";

// "Connect your agents" in Settings: open on the page, right under Members, for officers and owners
// alike, so nobody has to dig for it. It says what an assistant gets, gives the address to paste and
// the step for each common client, and folds the deeper part (agent mode, skills, Code Mode, the
// guardrails) into one disclosure. Managing access (the owner's switch, your connected assistants,
// what they changed) stays in the AI assistants section further down.
//
// In a try-it copy nothing here connects: the address and steps are shown so a visitor sees how it
// works, with a note that their own workspace is where it happens and the way to start one.

const SKILL_COUNT: Record<number, string> = { 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six" };

export type AgentsStatus = "on" | "off" | "demo";

const clients = (address: string): { name: string; how: string; code?: string }[] => [
  { name: "Claude", how: "Settings, then Connectors, then Add custom connector. Paste the address." },
  { name: "ChatGPT", how: "Settings, then Apps and Connectors, then Create. Paste the address as the MCP server URL." },
  { name: "Cursor", how: "Settings, then MCP, then Add new MCP server. Choose Streamable HTTP and paste the address." },
  { name: "Claude Code", how: "Run this in your terminal:", code: `claude mcp add --transport http coppice ${address}` },
];

export function ConnectAgents({ address, status, isOwner }: { address: string; status: AgentsStatus; isOwner: boolean }) {
  const cost = codeModeCost();
  const chip = status === "demo" ? "Demo" : status === "on" ? "Allowed here" : "Off here";
  return (
    <section className="lg-agents" id="agents" aria-labelledby="set-agents" data-tour="connect-agents">
      <div className="lg-agents-head">
        <h2 id="set-agents" className="lg-h2 lg-set-h2">
          Connect your agents
        </h2>
        <span className="lg-agents-chip" data-status={status}>
          {chip}
        </span>
      </div>
      <p className="lg-agents-lead">
        Work in Coppice from Claude, ChatGPT or Cursor. Your assistant gets the same doors you do: it claims before it logs, follows the same
        rules, and every change it makes shows its name.
      </p>

      {status === "demo" ? (
        <div className="lg-agents-note" role="note">
          <p>Connecting is switched off in the demo, since nothing here is kept. In your own workspace it takes about a minute.</p>
          <Link href="/signin" className="lg-btn lg-btn-sm lg-btn-primary">
            Sign in with Google to connect yours
          </Link>
        </div>
      ) : status === "off" ? (
        <div className="lg-agents-note" role="note">
          <p>
            {isOwner ? (
              <>
                Assistants are off in this workspace, so a connection would be refused. Switch them on first, then connect.
              </>
            ) : (
              <>Assistants are off in this workspace. Ask an owner to allow them, then connect with the steps below.</>
            )}
          </p>
          {isOwner && (
            <a href="#mcp" className="lg-btn lg-btn-sm lg-btn-primary">
              Turn assistants on
            </a>
          )}
        </div>
      ) : null}

      <div className="lg-agents-grid">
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
            Add it to your assistant
          </p>
          <ul className="lg-agents-clients">
            {clients(address).map((client) => (
              <li key={client.name}>
                <strong>{client.name}</strong>
                <span>
                  {client.how}
                  {client.code && (
                    <span className="lg-agents-cmd">
                      <CopyField value={client.code} label="Claude Code command" code copiedMessage="Command copied. Paste it into your terminal." />
                    </span>
                  )}
                </span>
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
            Sign in with the same Google account you use here. Coppice shows what the assistant asks for, read only or read and change, and you
            allow it or deny it. There is no API key to paste.
          </p>
        </div>
      </div>

      <details className="lg-agents-more" data-tour="agents-more">
        <summary>
          <span className="lg-agents-more-title">How it works under the hood</span>
          <span className="lg-agents-more-hint">Agent mode, skills, Code Mode and the guardrails</span>
        </summary>
        <dl className="lg-agents-facts">
          <div>
            <dt>Agent mode</dt>
            <dd>
              Every tool, written for agents instead of people, at <Link href="/agent">/agent</Link>, with input schemas at{" "}
              <a href="/agent.json">/agent.json</a> and plain text at <a href="/llms.txt">/llms.txt</a>. Point any agent there and it knows what Coppice
              can do before it connects.
            </dd>
          </div>
          <div>
            <dt>Agent skills</dt>
            <dd>
              {SKILL_COUNT[AGENT_SKILLS.length] ?? AGENT_SKILLS.length} ready-made skills teach an agent your club&apos;s rules: connecting, a weekly outreach run, importing an old
              tracker and the year-end handover. They live at <a href="/skills/index.txt">/skills</a>.
            </dd>
          </div>
          <div>
            <dt>Code Mode</dt>
            <dd>
              Loading all {cost.tools} tools takes roughly {cost.allTokens.toLocaleString("en-US")} tokens of an assistant&apos;s context before it does
              anything. Code Mode loads two, search_tools and call_tool, at roughly {cost.codeModeTokens.toLocaleString("en-US")}: about{" "}
              {cost.percentSaved}% less. The assistant looks up the tool it needs when it needs it, and call_tool runs it with the same checks.
            </dd>
          </div>
          <div>
            <dt>Guardrails</dt>
            <dd>
              An assistant can do what you can do and nothing more. It can&apos;t use Coppice&apos;s AI features, so it never spends your AI credits.
              It can&apos;t change members, roles, invitations, the claim window or the AI settings. Permanent deletes need your yes in the chat, and
              each person gets {MCP_LIMITS.read} reads and {MCP_LIMITS.action} changes a minute.
            </dd>
          </div>
        </dl>
        <p className="lg-agents-motto">Built for agents. Answerable to people.</p>
      </details>
    </section>
  );
}
