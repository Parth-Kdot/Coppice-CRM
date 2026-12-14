"use client";

import Link from "next/link";
import { useRef } from "react";
import { AGENT_ICON_PATHS } from "./agent-icons";
import { AGENTS, PHILOSOPHY } from "./copy";
import { useReveal } from "./reveal";

// Your agents: connecting an AI assistant over MCP, told beside a made-up exchange (one request,
// the two tool calls it makes, and the row it leaves in the queue). A folded "How it stays light"
// part covers agent mode, Code Mode, skills and paging for readers who care about context size.
// The section closes on the design philosophy from the launch talk, three numbered tenets.
// Nothing here is a live control; the example lines appear one after another once scrolled to,
// and are simply there under reduced motion or without script.
export function AgentsSection() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  const { mock } = AGENTS;
  return (
    <section ref={root} id="agents" className="ld-sec ld-agents" aria-labelledby="agents-title">
      <div className="ld-wrap ld-grid ld-agents-grid">
        <div className="ld-agents-copy">
          <p className="ld-eyebrow">{AGENTS.eyebrow}</p>
          <h2 id="agents-title" className="ld-h2">
            {AGENTS.headline}
          </h2>
          <p className="ld-sub">{AGENTS.body}</p>
          <ul className="ld-agents-points">
            {AGENTS.points.map((point) => (
              <li key={point.title}>
                <h3 className="ld-h4">{point.title}</h3>
                <p>{point.body}</p>
              </li>
            ))}
          </ul>
          <details className="ld-agents-more">
            <summary>
              <span>{AGENTS.more.summary}</span>
              <svg className="ld-more-chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="M3.5 6l4.5 4.5L12.5 6" />
              </svg>
            </summary>
            <dl>
              {AGENTS.more.items.map((item) => (
                <div key={item.title}>
                  <dt>{item.title}</dt>
                  <dd>{item.body}</dd>
                </div>
              ))}
            </dl>
          </details>
          <p className="ld-agents-link">
            <Link href={AGENTS.link.href} className="lg-btn">
              {AGENTS.link.label}
            </Link>
            <span className="ld-agents-link-hint">{AGENTS.link.hint}</span>
          </p>
        </div>

        <div className="ld-agents-mock">
          <p className="ld-ai-label">{mock.label}</p>
          <div className="ld-panel ld-chat" aria-hidden="true">
            <p className="ld-chat-you ld-reveal">{mock.ask}</p>
            <ol className="ld-chat-calls">
              {mock.calls.map((call) => (
                <li key={call.tool} className="ld-reveal">
                  <code>{call.tool}</code>
                  <span>{call.detail}</span>
                </li>
              ))}
            </ol>
            <div className="ld-chat-reply ld-reveal">
              <span className="ld-chat-mark">
                <svg viewBox="0 0 24 24" width="16" height="16" focusable="false">
                  <path d={AGENT_ICON_PATHS.claude} />
                </svg>
                {mock.assistant}
              </span>
              <p>{mock.reply}</p>
            </div>
          </div>
          <div className="ld-panel ld-chat-row ld-reveal" aria-hidden="true">
            <p className="ld-panel-title lg-sc">Queue</p>
            <p className="ld-chat-rowline">
              <span className="ld-chat-name">{mock.row.name}</span>
              <span className="ld-chat-stage">{mock.row.stage}</span>
              <span className="ld-chat-via">{mock.row.via}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="ld-wrap">
        <div className="ld-philo">
          <p className="ld-eyebrow">{PHILOSOPHY.eyebrow}</p>
          <h2 id="philo-title" className="ld-h2 ld-philo-title">
            {PHILOSOPHY.headline.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </h2>
          <ol className="ld-philo-tenets">
            {PHILOSOPHY.tenets.map((tenet, i) => (
              <li key={tenet.line} className="ld-reveal">
                <span className="ld-philo-num" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="ld-h3">{tenet.line}</h3>
                <p>{tenet.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
