"use client";

import Link from "next/link";
import { useRef } from "react";
import { Tick } from "../ledger/marks";
import { AGENT_ICON_PATHS } from "./agent-icons";
import { AGENTS } from "./copy";
import { useReveal } from "./reveal";

// Your agents: connecting an AI agent over MCP, told beside an exchange set in the made-up
// demo workspace (one request, the two tool calls it makes, and the row it leaves in the queue).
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
          <p className="ld-agents-link">
            <Link href={AGENTS.link.href} className="lg-btn">
              {AGENTS.link.label}
            </Link>
          </p>
        </div>

        <div className="ld-agents-mock">
          <div className="ld-panel ld-chat" aria-hidden="true">
            <p className="ld-chat-you ld-reveal">{mock.ask}</p>
            <ol className="ld-chat-calls">
              {mock.calls.map((call) => (
                <li key={call} className="ld-reveal">
                  <Tick size={16} auto={false} className="lg-tick-draw" />
                  {call}
                </li>
              ))}
            </ol>
            <div className="ld-chat-reply ld-reveal">
              <span className="ld-chat-mark">
                <svg viewBox="0 0 24 24" width="16" height="16" focusable="false">
                  <path d={AGENT_ICON_PATHS.claude} />
                </svg>
                {mock.agent}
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
    </section>
  );
}
