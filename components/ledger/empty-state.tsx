import Link from "next/link";
import type { ReactNode } from "react";
import { SCREENS } from "@/components/landing/copy";
import { isConfigured } from "@/lib/ai/client";
import { Bars } from "./bars";
import { HeroDeck } from "./capsule/hero-deck";
import type { RecapPage } from "./capsule/recap-pages";
import { AiDraftIcon, CheckIcon, HourglassIcon } from "./icons";
import "./empty-state.css";

// What a page shows before it has anything to show: Ask Coppice with AI off, Stats before any
// outreach, the Time Capsule before anything is logged this year, the fact sheet before any fact.
// One shape everywhere, so a new workspace never meets a title and one grey line:
//   what the page does, in one sentence;
//   a small example of the page with data in it, drawn in HTML so it is sharp at any size, hidden
//   from screen readers;
//   and the one thing that unlocks it, for this person (an owner gets the link, an officer who to ask).
// Server components only; the pages pass in who is looking and what the workspace has.

type Props = {
  title: string;
  body: ReactNode;
  preview: ReactNode;
  // The one action that unlocks the page (a link styled as the primary button), or null when only
  // someone else can (the note then says who).
  action?: ReactNode;
  note?: ReactNode;
  tour?: string;
  labelId: string;
};

export function EmptyState({
  title,
  body,
  preview,
  action,
  note,
  tour,
  labelId,
}: Props) {
  return (
    <section className="lg-blank" aria-labelledby={labelId} data-tour={tour}>
      <div className="lg-blank-text">
        <h2 id={labelId} className="lg-blank-title">
          {title}
        </h2>
        <div className="lg-blank-body">{body}</div>
        {action && <div className="lg-blank-act">{action}</div>}
        {note && <div className="lg-blank-note">{note}</div>}
      </div>
      <div className="lg-blank-preview">
        <div className="lg-blank-frame" aria-hidden="true">
          {preview}
        </div>
      </div>
    </section>
  );
}

// ----- Ask Coppice, with AI off or not available -----

// Three made-up companies that are due, as the queue would show them. Also beside a new club's first steps.
export function DueRows() {
  return (
    <ul className="lg-duerows">
      {SCREENS.ask.questions[0].rows.map((row) => (
        <li key={row.name}>
          <span className="lg-duerows-co">
            <b>{row.name}</b>
            <small>
              <HourglassIcon size={13} /> {row.note}
            </small>
          </span>
          {"held" in row ? <em>{row.held} has it</em> : <em className="lg-duerows-claim">{SCREENS.ask.claim}</em>}
        </li>
      ))}
    </ul>
  );
}

// One question and its answer, the same ones the landing page plays.
function AskPreview() {
  const { ask, answer } = SCREENS.ask.questions[0];
  return (
    <div className="lg-askpic">
      <p className="lg-askpic-you">{ask}</p>
      <div className="lg-askpic-reply">
        <span className="lg-askpic-who">
          <AiDraftIcon size={18} />
        </span>
        <div className="lg-askpic-card">
          <p className="lg-askpic-say">{answer}</p>
          <DueRows />
        </div>
      </div>
    </div>
  );
}

export function AskOffState({
  workspaceId,
  isOwner,
  aiOn = false,
}: {
  workspaceId: string;
  isOwner: boolean;
  aiOn?: boolean;
}) {
  const unavailable = !isConfigured() && !aiOn;
  return (
    <EmptyState
      labelId="ask-off-h"
      title="Meet the chatbot that knows all your sponsors"
      body={<p>Ask who&apos;s overdue, who replied, or what to do next.</p>}
      preview={
        <AskPreview />
      }
      action={
        !unavailable && isOwner ? (
          <Link
            href={`/${workspaceId}/settings#ai`}
            className="lg-btn lg-btn-primary"
          >
            Turn on AI features
          </Link>
        ) : null
      }
      note={
        unavailable ? (
          <p>
            AI isn&apos;t working on Coppice right now. Search (Ctrl K or /)
            still finds any company.
          </p>
        ) : isOwner ? (
          <p>Turn on AI to use it. Your whole team gets it.</p>
        ) : (
          <p>
            <strong>Ask an owner</strong> to turn AI on in Settings.
          </p>
        )
      }
    />
  );
}

// ----- Stats, before any outreach is logged -----

// A small template table with made-up numbers, labelled as an example under it.
function StatsPreview() {
  const rows = [
    { name: "Short first ask", sent: 24, rate: 42, badge: "Best" },
    { name: "Season recap", sent: 19, rate: 26 },
    { name: "Friendly nudge", sent: 21, rate: 10, badge: "Worst" },
  ];
  return (
    <div className="lg-blank-mock">
      <p className="lg-blank-mock-h">Templates</p>
      <table className="lg-blank-table">
        <thead>
          <tr>
            <th>Template</th>
            <th>Sent</th>
            <th>Replied</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>
                {r.name}
                {r.badge && (
                  <span
                    className="lg-blank-badge"
                    data-kind={r.badge === "Best" ? "best" : "worst"}
                  >
                    {r.badge}
                  </span>
                )}
              </td>
              <td className="lg-num">{r.sent}</td>
              <td>
                <span className="lg-num">{r.rate}%</span>
                <Bars
                  className="lg-blank-bar"
                  viewBox="0 0 100 6"
                  bars={[
                    { width: 100, height: 6, className: "lg-blank-bar-bg" },
                    { width: r.rate * 2, height: 6, className: "lg-blank-bar-fg" },
                  ]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatsEmptyState({
  workspaceId,
  isOwner,
  companies,
}: {
  workspaceId: string;
  isOwner: boolean;
  companies: number;
}) {
  const base = `/${workspaceId}`;
  return (
    <EmptyState
      labelId="stats-empty-h"
      title="See which emails get replies"
      body={<p>Pick a template when you log an email. Coppice shows you which ones sponsors answer.</p>}
      preview={<StatsPreview />}
      action={
        companies === 0 ? (
          <Link href={`${base}/import`} className="lg-btn lg-btn-primary">
            Add your sponsor list
          </Link>
        ) : (
          <Link href={base} className="lg-btn lg-btn-primary">
            Log your first outreach
          </Link>
        )
      }
      note={
        isOwner ? (
          <p>
            No templates yet?{" "}
            <Link href={`${base}/settings#templates`} className="lg-link">
              Add one in Settings
            </Link>
            .
          </p>
        ) : (
          <p>
            Owners add templates in Settings.
          </p>
        )
      }
    />
  );
}

// ----- The Time Capsule, before anything is logged this year -----

// The story cards of a made-up year, drawn by the same component as the real ones.
const MONTHS: [string, number][] = [["J", 0], ["A", 4], ["S", 26], ["O", 73], ["N", 58], ["D", 31], ["J", 40], ["F", 35], ["M", 22], ["A", 12], ["M", 5], ["J", 0]];
const SAMPLE_RECAP: RecapPage[] = [
  {
    key: "reached", kind: "figure", theme: "paper", kicker: "The team reached out", value: "54", line: "companies heard from this board this year.",
    viz: { type: "steps", steps: [{ label: "Reached out to", value: 54 }, { label: "Wrote back", value: 36 }, { label: "Became sponsors", value: 10 }] },
  },
  {
    key: "month", kind: "figure", theme: "ink", kicker: "The busiest month", value: "October", word: true, line: "73 emails and calls, your most in any month.",
    viz: { type: "bars", bars: MONTHS.map(([label, value]) => ({ label, value, peak: value === 73 })) },
  },
  { key: "replies", kind: "figure", theme: "moss", kicker: "The replies", value: "67%", line: "of the companies contacted this year replied.", viz: { type: "ring", pct: 67 } },
];

export function CapsuleEmptyState({
  workspaceId,
}: {
  workspaceId: string;
}) {
  return (
    <EmptyState
      labelId="cap-hero-h"
      tour="capsule-recap-card"
      title="Your year, wrapped"
      body={<p>See your biggest month, your best replies and who said yes. Then pass it all to the next board.</p>}
      preview={
        <div className="lg-blank-deck">
          <HeroDeck pages={SAMPLE_RECAP} label="" />
        </div>
      }
      action={
        <Link href={`/${workspaceId}`} className="lg-btn lg-btn-primary">
          Log outreach from the queue
        </Link>
      }
      note={
        <p>
          Log a few emails to unlock it.
        </p>
      }
    />
  );
}

// ----- The fact sheet, before any fact -----

function FactsPreview() {
  const facts = [
    "We reach 900 students at 6 schools each season.",
    "Gold sponsors get their logo on the car and the team shirts.",
    "The team has 28 members across 4 subteams.",
  ];
  return (
    <div className="lg-blank-mock">
      <p className="lg-blank-mock-h">Verified</p>
      <ul className="lg-blank-facts">
        {facts.map((fact) => (
          <li key={fact}>
            <CheckIcon size={14} className="lg-blank-tick" />
            <span>{fact}</span>
          </li>
        ))}
      </ul>
      <p className="lg-blank-mock-foot">
        Draft: &ldquo;...we reach 900 students at 6 schools each
        season...&rdquo;
      </p>
    </div>
  );
}

export function FactsEmptyState({
  isOwner,
  note,
}: {
  isOwner: boolean;
  note?: ReactNode;
}) {
  return (
    <EmptyState
      labelId="facts-empty-h"
      title="Write it once, use it in every email"
      body={<p>Add your members, reach, results and sponsor tiers.</p>}
      preview={<FactsPreview />}
      action={
        isOwner ? (
          <a href="#facts-new" className="lg-btn lg-btn-primary">
            Add your first fact
          </a>
        ) : null
      }
      note={
        note ??
        (isOwner ? null : (
          <p>
            An owner adds facts here. Ask one to start.
          </p>
        ))
      }
    />
  );
}
