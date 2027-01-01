import Link from "next/link";
import type { ReactNode } from "react";
import { AGENT_ICON_PATHS } from "@/components/landing/agent-icons";
import { agentClients } from "@/lib/agent/clients";
import { PathMark } from "./bars";
import { CopyButton, CopyField } from "./copy-field";

// "Connect your agents" in Settings: right under Members, for officers and owners alike, so nobody
// has to dig for it. While agents are off here (a demo copy included) the steps and the example are
// folded to one line, so the everyday settings below stay near; a link to #agents opens them
// (data-open-from-hash, invite-form.tsx OpenFromHash), and so does the tour card that points inside. Everything about outside agents (Claude, ChatGPT, Cursor and
// the like, over MCP) lives in this one section: the owner's switch at the top (`control`), the
// address to paste, a tile for each common client with its steps and its own Copy, a short example
// of what asking looks like, then agent access and activity (`access`: your connected agents, what
// agents changed), folded, and a small link to /agent for developers.
// Coppice's own AI is a separate section further down (AI features).
//
// In a try-it copy nothing here connects: the address and steps are shown so a visitor sees how it
// works, with a note that their own workspace is where it happens and the way to start one.

export type AgentsStatus = "on" | "off" | "demo";

const PILL: Record<AgentsStatus, string> = { on: "On in this workspace", off: "Off", demo: "Demo" };

// A command (or a settings block, its lines kept) split where a person would break it: after the words,
// and after each "/" of the address, so it wraps inside its box at any width and never hides behind a scroll.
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
  const guide = (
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
            {agentClients(address).map((client) => (
              <li key={client.key} className="lg-agents-client" data-wide={client.wide || undefined} data-client={client.key}>
                <p className="lg-agents-client-name">
                  <PathMark className="lg-agents-mark" path={AGENT_ICON_PATHS[client.key === "claude-code" ? "claude" : client.key]} />
                  {client.name}
                </p>
                <ol className="lg-agents-client-steps">
                  {client.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                {client.code && <Command text={client.code} />}
                {client.note && <p className="lg-agents-client-note">{client.note}</p>}
                <div className="lg-agents-client-acts">
                  {client.open && (
                    <a href={client.open.href} className="lg-btn lg-btn-sm lg-btn-primary">
                      {client.open.label}
                    </a>
                  )}
                  <CopyButton value={client.copy.value} label={client.copy.label}>
                    {client.copy.button}
                  </CopyButton>
                </div>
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
            Use the same Google account you use here. You choose whether it can only read or also make changes.
          </p>
        </div>
      </div>

      {/* What it looks like once connected: one question and the kind of answer that comes back. */}
      <figure className="lg-agents-example" aria-labelledby="agents-example-cap">
        <figcaption id="agents-example-cap" className="lg-agents-example-cap">
          Then just ask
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
  );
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
        Ask Claude, ChatGPT or Cursor about your sponsors and have it log your outreach.
      </p>
      {control && <div className="lg-agents-switch">{control}</div>}

      {status === "demo" ? (
        <div className="lg-agents-note" role="note">
          <p>Sign in to connect yours. It takes about a minute.</p>
          <Link href="/signin" className="lg-btn lg-btn-sm lg-btn-primary">
            Sign in with Google to connect yours
          </Link>
        </div>
      ) : status === "off" && !isOwner ? (
        <div className="lg-agents-note" role="note">
          <p>
            Agents are off in this workspace. <strong>Ask an owner</strong> to turn them on, then connect with the steps below.
          </p>
        </div>
      ) : null}

      {status === "on" ? (
        guide
      ) : (
        <details className="lg-agents-more lg-agents-guide" data-open-from-hash>
          <summary>
            <span className="lg-agents-more-title">How to connect an agent</span>
          </summary>
          {guide}
        </details>
      )}

      <details className="lg-agents-more lg-agents-accessdisc" id="mcp" data-tour="mcp">
        <summary>
          <span className="lg-agents-more-title">Agent access and activity</span>
          <span className="lg-agents-more-hint">{accessHint}</span>
        </summary>
        {access}
      </details>

      <p className="lg-agents-dev">
        <Link href="/agent" className="lg-link">
          For developers
        </Link>
      </p>
    </section>
  );
}
