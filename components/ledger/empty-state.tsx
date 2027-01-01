import Link from "next/link";
import type { ReactNode } from "react";
import { SCREENS } from "@/components/landing/copy";
import { Shot } from "@/components/landing/shot";
import { isConfigured } from "@/lib/ai/client";
import { CheckIcon } from "./icons";
import "./empty-state.css";

// What a page shows before it has anything to show: Ask Coppice with AI off, Stats before any
// outreach, the Time Capsule before anything is logged this year, the fact sheet before any fact.
// One shape everywhere, so a new workspace never meets a title and one grey line:
//   what the page does, in one sentence;
//   a small picture of the page with data in it (a real screenshot of the made-up demo club where
//   there is one, otherwise a small example drawn in HTML and labelled as an example);
//   the one thing that unlocks it, for this person (an owner gets the link, an officer who to ask);
//   and where to see it filled in.
// Server components only; the pages pass in who is looking and what the workspace has.

type Props = {
  kicker: string;
  title: string;
  body: ReactNode;
  preview: ReactNode;
  // Under the preview: where it comes from ("Example, made-up numbers").
  caption: string;
  // The one action that unlocks the page (a link styled as the primary button), or null when only
  // someone else can (the note then says who).
  action?: ReactNode;
  note?: ReactNode;
  // Where to see the page filled in.
  more?: { href: string; label: string };
  tour?: string;
  labelId: string;
};

export function EmptyState({
  kicker,
  title,
  body,
  preview,
  caption,
  action,
  note,
  more,
  tour,
  labelId,
}: Props) {
  return (
    <section className="lg-blank" aria-labelledby={labelId} data-tour={tour}>
      <div className="lg-blank-text">
        <p className="lg-blank-kicker">{kicker}</p>
        <h2 id={labelId} className="lg-blank-title">
          {title}
        </h2>
        <div className="lg-blank-body">{body}</div>
        {action && <div className="lg-blank-act">{action}</div>}
        {note && <div className="lg-blank-note">{note}</div>}
        {more && (
          <p className="lg-blank-more">
            <Link href={more.href} className="lg-link">
              {more.label}
            </Link>
          </p>
        )}
      </div>
      <figure className="lg-blank-preview">
        <div className="lg-blank-frame" aria-hidden="true">
          {preview}
        </div>
        <figcaption className="lg-blank-cap">{caption}</figcaption>
      </figure>
    </section>
  );
}

// The landing page's screenshots of the demo workspace: the homepage section where they sit.
const SEE_FILLED = {
  href: "/#app",
  label: "See it filled in, on the Coppice homepage",
};

// ----- Ask Coppice, with AI off or not available -----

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
      kicker={
        unavailable ? "Not available right now" : "One of Coppice's AI features"
      }
      title="Ask about your pipeline in plain words"
      body={
        <p>
          Type a question like &ldquo;Who&apos;s overdue?&rdquo; or &ldquo;Which
          companies replied but have no follow-up?&rdquo; and the answer comes
          back as rows read straight from your workspace, with Claim and Log
          outreach one press away.
        </p>
      }
      preview={
        <Shot
          image={SCREENS.ask}
          sizes="(max-width: 760px) 92vw, 420px"
          className="lg-blank-shot"
        />
      }
      caption="Ask Coppice in the demo workspace, a made-up club."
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
          <p>
            AI features are off until an owner turns them on, for everyone in
            this workspace. Nothing is sent to an AI provider while they&apos;re
            off.
          </p>
        ) : (
          <p>
            AI features are off for this workspace.{" "}
            <strong>Ask an owner</strong> to turn them on in Settings. Until
            then, search (Ctrl K or /) finds any company.
          </p>
        )
      }
      more={SEE_FILLED}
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
                <svg
                  className="lg-blank-bar"
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  focusable="false"
                >
                  <rect
                    x="0"
                    y="0"
                    width="100"
                    height="6"
                    className="lg-blank-bar-bg"
                  />
                  <rect
                    x="0"
                    y="0"
                    width={r.rate * 2}
                    height="6"
                    className="lg-blank-bar-fg"
                  />
                </svg>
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
      kicker="Fills in as you log outreach"
      title="See which emails get replies"
      body={
        <p>
          Pick a template when you log outreach, and Stats shows which ones
          sponsors answer, with a likely range instead of a guess. A template is
          named best or worst only once the numbers can tell them apart.
        </p>
      }
      preview={<StatsPreview />}
      caption="Example with made-up numbers."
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
            , then pick it when you log an email.
          </p>
        ) : (
          <p>
            Owners add templates in Settings; you pick one each time you log an
            email.
          </p>
        )
      }
    />
  );
}

// ----- The Time Capsule, before anything is logged this year -----

export function CapsuleEmptyState({
  workspaceId,
  yearLabel,
}: {
  workspaceId: string;
  yearLabel: string;
}) {
  return (
    <EmptyState
      labelId="cap-hero-h"
      tour="capsule-recap-card"
      kicker={`Board of ${yearLabel}`}
      title="Your year in Coppice, as a dozen story cards"
      body={
        <p>
          As your team logs outreach, this turns the year into cards: the
          busiest month, who replied, the sponsors who said yes. When your board
          steps down, it walks you through handing everything to the next one.
        </p>
      }
      preview={
        <div className="lg-blank-cards">
          {SCREENS.capsule.shots.map((shot) => (
            <Shot
              key={shot.src}
              image={shot}
              sizes="(max-width: 760px) 30vw, 140px"
              className="lg-blank-shot"
            />
          ))}
        </div>
      }
      caption="Cards from the demo workspace, a made-up club."
      action={
        <Link href={`/${workspaceId}`} className="lg-btn lg-btn-primary">
          Log outreach from the queue
        </Link>
      }
      note={
        <p>
          Nothing is logged yet this year. The cards open once the team has
          logged a few emails.
        </p>
      }
      more={SEE_FILLED}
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
  aiReady,
  note,
}: {
  isOwner: boolean;
  aiReady: boolean;
  note?: ReactNode;
}) {
  return (
    <EmptyState
      labelId="facts-empty-h"
      kicker={isOwner ? (aiReady ? "Start here before drafting" : "Start here") : "Nothing verified yet"}
      title="The facts your sponsor emails can stand on"
      body={
        <p>
          Write down the true numbers about your club once: members, reach,
          results, sponsor tiers. AI drafts only state facts an owner verified,
          and the fact check flags anything else.
        </p>
      }
      preview={<FactsPreview />}
      caption="Example facts for a made-up club."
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
            An owner adds and verifies facts here. Ask one to start with your
            sponsorship packet.
          </p>
        ))
      }
    />
  );
}
