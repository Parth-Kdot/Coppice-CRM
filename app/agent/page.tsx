import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { agentCatalog } from "@/lib/agent/catalog";
import "./agent.css";

// Agent mode: the whole site with the interface stripped away, leaving what an AI agent needs to
// use Coppice: where to connect, how to sign in, and every tool with what it does and what it
// takes. Public, because it describes capabilities only and holds no data. The same content is at
// /agent.json (with input schemas) and /llms.txt.

export const metadata: Metadata = {
  title: "Agent mode",
  description: "Every Coppice capability an AI agent can use, with how to connect. Also at /agent.json and /llms.txt.",
  alternates: { types: { "application/json": "/agent.json", "text/plain": "/llms.txt" } },
};

export const viewport: Viewport = { themeColor: "#050505", colorScheme: "dark" };

export default function AgentModePage() {
  const c = agentCatalog();
  return (
    <div className="ag">
      <div className="ag-scan" aria-hidden="true" />
      <header className="ag-head">
        <p className="ag-brand">
          COPPICE <span className="ag-dim">{"//"}</span> AGENT MODE<span className="ag-cursor" aria-hidden="true" />
        </p>
        <nav className="ag-nav" aria-label="Agent mode">
          <a href="/agent.json">agent.json</a>
          <a href="/llms.txt">llms.txt</a>
          <Link href="/">Exit agent mode</Link>
        </nav>
      </header>

      <main className="ag-main">
        <h1 className="ag-h1">Interface removed. {c.toolCount} capabilities remain.</h1>
        <p className="ag-lede">{c.summary}</p>

        <section className="ag-block" aria-labelledby="ag-connect">
          <h2 id="ag-connect" className="ag-h2">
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
          <h2 id="ag-rules" className="ag-h2">
            <span className="ag-dim">02</span> Rules
          </h2>
          <p className="ag-rules">{c.mcp.rules}</p>
        </section>

        {c.groups.map((group, i) => (
          <section key={group.key} className="ag-block ag-group" aria-labelledby={`ag-${group.key}`}>
            <h2 id={`ag-${group.key}`} className="ag-h2">
              <span className="ag-dim">{String(i + 3).padStart(2, "0")}</span> {group.title}{" "}
              <span className="ag-dim">[{group.tools.length}]</span>
            </h2>
            <ul className="ag-tools">
              {group.tools.map((tool) => (
                <li key={tool.name} className="ag-tool">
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

        <p className="ag-foot">
          <span className="ag-dim">EOF</span> No data is shown here. Everything an agent reads or changes goes through the endpoint above, as
          the person who connected it, and every change is listed in that workspace&apos;s Settings.
        </p>
      </main>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="ag-dl-row">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
