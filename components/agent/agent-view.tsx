import Link from "next/link";
import type { ReactNode } from "react";
import type { AgentCatalog } from "@/lib/agent/catalog";
import { AgentParse } from "./agent-parse";
import "./agent.css";

// What agent mode shows: where to connect, the rules and every MCP tool. Pure markup, so the /agent
// page renders it on the server and the landing page's button renders it in place, from
// /agent.json, the moment its blackout finishes (no page load in between). onExit is set in that
// second case, where leaving means closing the view rather than following a link. parse is set there
// too: the view then starts hidden and AgentParse prints it line by line (see agent-parse.tsx).

export function AgentView({ catalog: c, onExit, parse = false }: { catalog: AgentCatalog; onExit?: () => void; parse?: boolean }) {
  return (
    <div className={parse ? "ag ag-parse" : "ag"}>
      {parse && <AgentParse />}
      <header className="ag-head">
        <p className="ag-brand">
          COPPICE <span className="ag-dim">{"//"}</span> AGENT MODE<span className="ag-cursor" aria-hidden="true" />
        </p>
        <nav className="ag-nav" aria-label="Agent mode">
          <a href="/agent.json">agent.json</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="/skills/index.txt">skills</a>
          {onExit ? (
            <button type="button" className="ag-exit" onClick={onExit}>
              Exit agent mode
            </button>
          ) : (
            <Link href="/">Exit agent mode</Link>
          )}
        </nav>
      </header>

      <main className="ag-main">
        <h1 className="ag-h1 ag-line">
          Interface removed. <span className="ag-count">{c.toolCount}</span> capabilities remain.
        </h1>
        <p className="ag-lede ag-line">{c.summary}</p>

        <section className="ag-block" aria-labelledby="ag-connect">
          <h2 id="ag-connect" className="ag-h2 ag-line">
            <span className="ag-dim">01</span> Connect
          </h2>
          <dl className="ag-dl">
            <Row term="endpoint">
              <span className="ag-verb">POST</span> <code>{c.mcp.endpoint}</code>
            </Row>
            <Row term="transport">{c.mcp.transport}</Row>
            <Row term="auth">{c.mcp.auth.type}</Row>
            <Row term="discovery">
              <code>{c.mcp.auth.protectedResourceMetadata}</code>
              <br />
              <code>{c.mcp.auth.authorizationServerMetadata}</code>
            </Row>
            {c.mcp.auth.scopes.map((s) => (
              <Row key={s.scope} term={s.scope}>
                {s.grants}
              </Row>
            ))}
            <Row term="limits">
              {c.mcp.rateLimits.readsPerMinute} reads and {c.mcp.rateLimits.changesPerMinute} changes per minute, per person
            </Row>
            <Row term="setup">{c.mcp.auth.setup}</Row>
          </dl>
        </section>

        <section className="ag-block" aria-labelledby="ag-rules">
          <h2 id="ag-rules" className="ag-h2 ag-line">
            <span className="ag-dim">02</span> Rules
          </h2>
          <p className="ag-rules ag-line">{c.mcp.rules}</p>
        </section>

        {c.groups.map((group, i) => (
          <section key={group.key} className="ag-block ag-group" aria-labelledby={`ag-${group.key}`}>
            <h2 id={`ag-${group.key}`} className="ag-h2 ag-line">
              <span className="ag-dim">{String(i + 3).padStart(2, "0")}</span> {group.title}{" "}
              <span className="ag-dim">[{group.tools.length}]</span>
            </h2>
            <ul className="ag-tools">
              {group.tools.map((tool) => (
                <li key={tool.name} className="ag-tool ag-line">
                  <details>
                    <summary>
                      <span className="ag-name">{tool.name}</span>
                      <span className={tool.access === "read" ? "ag-tag ag-tag-read" : "ag-tag ag-tag-write"}>{tool.access}</span>
                      {tool.destructive && <span className="ag-tag ag-tag-danger">destructive</span>}
                      <span className="ag-desc">{tool.description}</span>
                    </summary>
                    <pre className="ag-schema">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <p className="ag-foot ag-line">
          <span className="ag-dim">EOF</span> No data is shown here. Everything an agent reads or changes goes through the endpoint above, as
          the person who connected it, and every change is listed in that workspace&apos;s Settings.
        </p>
      </main>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="ag-dl-row ag-line">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
