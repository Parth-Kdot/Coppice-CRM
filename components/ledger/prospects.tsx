"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { focusSoon } from "@/components/ledger/focus";
import { AiDraftIcon, DuplicateIcon, ExternalIcon, WarningIcon } from "@/components/ledger/icons";
import { QuillWait } from "@/components/ledger/marks";
import { OverflowMenu } from "@/components/ledger/overflow-menu";
import { ErrorLine } from "@/components/ledger/shared";
import { ShowMore } from "@/components/ledger/show-more";
import { when } from "@/lib/dates";
import { LANE_LABELS, SCOUT_PAGES_MAX, type ProspectLaneName } from "@/lib/limits";
import type { ActionResult } from "@/lib/validation";
import "@/components/ledger/research.css";
import "@/components/ledger/prospects.css";

// Plain shapes from the server page (lib/research/prospects.ts and lib/research/scout.ts), copied
// here so this client file pulls in no server code.
export type ScoutPageChoice = { id: string; label: string; lane: ProspectLaneName; url: string };
type Summary = { pagesRead: number; found: number; kept: number; alreadyInWorkspace: number; archivedInWorkspace: number; alreadySuggested: number; maybePerson: number; dropped: number };
export type Prospect = {
  id: string;
  name: string;
  website: string | null;
  lane: ProspectLaneName;
  quote: string;
  flagged: boolean;
  pageLabel: string;
  pageUrl: string | null;
  lookalikes: { id: string; name: string }[];
};
export type RunView = {
  status: "READY" | "NO_PAGES" | "FAILED" | "RUNNING";
  createdAt: Date;
  createdBy: string;
  summary: Summary;
  pages: { position: number; label: string; url: string; finalUrl: string | null; skipped: string | null; injection: string[] }[];
};
type ScoutResult = { runId: string; status: "READY" | "NO_PAGES"; summary: Summary };
type Action<T = undefined> = (prev: ActionResult<T> | null, form: FormData) => Promise<ActionResult<T>>;

type Props = {
  workspaceId: string;
  isOwner: boolean;
  scoutPages: ScoutPageChoice[];
  runsLeft: number;
  callsLeft: number;
  prospects: Prospect[];
  setAside: Prospect[];
  latest: RunView | null;
  actions: { start: Action<ScoutResult>; aside: Action };
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// What a run came to, in one or two plain sentences.
export function summaryLine(run: Pick<RunView, "status" | "summary" | "pages">): string {
  const s = run.summary;
  const pages = `Read ${s.pagesRead} of ${plural(run.pages.length, "page", "pages")}.`;
  if (run.status === "NO_PAGES") return `${pages} None could be read, so the AI wasn't asked.`;
  if (run.status === "FAILED") return `${pages} The AI call failed, so nothing new is shown.`;
  const left = [
    s.alreadyInWorkspace && `${s.alreadyInWorkspace} already in the workspace`,
    s.archivedInWorkspace && `${s.archivedInWorkspace} archived here`,
    s.alreadySuggested && `${s.alreadySuggested} suggested before`,
    s.maybePerson && `${s.maybePerson} that may name a person`,
    s.dropped && `${s.dropped} that didn't check out`,
  ].filter(Boolean);
  const found = `The AI named ${plural(s.found, "organization", "organizations")} and ${s.kept} ${s.kept === 1 ? "is" : "are"} new.`;
  return left.length > 0 ? `${pages} ${found} Left out: ${left.join(", ")}.` : `${pages} ${found}`;
}

// Find prospects: owners run Prospect Scout on up to four Scout pages; everyone sees and decides
// the suggestions. A suggestion becomes a company only through the normal Add form.
export function ProspectsScreen(props: Props) {
  const id = useId();
  const [state, startAction, pending] = useActionState(props.actions.start, null);
  const [picked, setPicked] = useState(() => new Set(props.scoutPages.slice(0, SCOUT_PAGES_MAX).map((p) => p.id)));
  const runButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!state || document.activeElement !== document.body) return;
    focusSoon(state.ok ? () => list.current?.querySelector<HTMLElement>("h2") ?? null : runButton.current);
  }, [state]);

  const toggle = (pageId: string, on: boolean) =>
    setPicked((now) => {
      const next = new Set(now);
      if (on) next.add(pageId);
      else next.delete(pageId);
      return next;
    });
  const blocked = props.runsLeft <= 0 || props.callsLeft < 1;

  return (
    <>
      {props.isOwner && (
        <section className="lg-draftpanel lg-scout" aria-labelledby={`${id}-run`}>
          <div className="lg-draft-head">
            <h2 id={`${id}-run`} className="lg-h2">
              Look on Scout pages
            </h2>
            <p className="lg-hint">
              Coppice reads only pages you marked for Scout in Settings, masks emails and phone numbers, and asks Google&apos;s AI which
              organizations they name. One AI call per run. {plural(props.runsLeft, "run", "runs")} left for you today.
            </p>
          </div>
          {props.scoutPages.length === 0 ? (
            <p className="lg-draftoff">
              No Scout pages yet. In{" "}
              <Link href={`/${props.workspaceId}/settings#research-sources`} className="lg-link">
                Settings
              </Link>
              , give a research page a lane, such as another club&apos;s sponsor page.
            </p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                startTransition(() => startAction(data));
              }}
              className="lg-briefform"
            >
              <input type="hidden" name="workspaceId" value={props.workspaceId} />
              <fieldset className="lg-chipset">
                <legend className="lg-label">
                  Scout pages to read ({picked.size} of up to {SCOUT_PAGES_MAX})
                </legend>
                <div className="lg-chips">
                  {props.scoutPages.map((p) => (
                    <label key={p.id} className="lg-chipx" title={p.url}>
                      <input
                        type="checkbox"
                        name="sourceId"
                        value={p.id}
                        checked={picked.has(p.id)}
                        disabled={!picked.has(p.id) && picked.size >= SCOUT_PAGES_MAX}
                        onChange={(e) => toggle(p.id, e.target.checked)}
                      />
                      <span>
                        {p.label} <small className="lg-scout-chiplane">({LANE_LABELS[p.lane]})</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="lg-draftgo">
                <button ref={runButton} type="submit" disabled={pending || picked.size === 0 || blocked} className="lg-btn lg-btn-primary">
                  <AiDraftIcon size={18} />
                  {pending ? "Reading... (up to a few minutes)" : "Look for prospects"}
                </button>
              </div>
              {props.callsLeft < 1 && <ErrorLine>This workspace has no AI calls left for the last 30 days. An owner can raise the limit in Settings.</ErrorLine>}
              {state && !state.ok && <ErrorLine>{state.error}</ErrorLine>}
            </form>
          )}
          {pending && <QuillWait label="Reading the pages, then checking every name against them. This takes up to a few minutes." />}
        </section>
      )}

      {props.latest && <LatestRun run={props.latest} />}

      <section ref={list} className="lg-scout-list" aria-labelledby={`${id}-list`}>
        <h2 id={`${id}-list`} className="lg-h2" tabIndex={-1}>
          Suggestions ({props.prospects.length})
        </h2>
        <p className="lg-hint lg-brief-note">
          Each one quotes the page that names it. Open the page and check it; nothing is added until someone saves it as a company.
        </p>
        {props.prospects.length === 0 ? (
          <p className="lg-brief-empty">
            {props.isOwner ? "No new suggestions. Run Scout on a page above." : "No new suggestions. An owner can run Prospect Scout on this page."}
          </p>
        ) : (
          <ShowMore initial={20} label="suggestions" as="ul" listClassName="lg-scout-cards" listLabel="Suggestions">
            {props.prospects.map((p) => (
              <ProspectCard key={p.id} prospect={p} {...props} />
            ))}
          </ShowMore>
        )}
        {props.setAside.length > 0 && (
          <details className="lg-more lg-scout-aside">
            <summary>Set aside ({props.setAside.length})</summary>
            <ul>
              {props.setAside.map((p) => (
                <li key={p.id} className="lg-scout-asiderow">
                  <span>
                    <strong>{p.name}</strong> <span className="lg-hint">from {p.pageLabel}</span>
                  </span>
                  <ActionForm action={props.actions.aside} submitLabel="Bring back" submitAriaLabel={`Bring back ${p.name}`} successMessage={`${p.name} is back on the list.`} small>
                    <input type="hidden" name="workspaceId" value={props.workspaceId} />
                    <input type="hidden" name="prospectId" value={p.id} />
                    <input type="hidden" name="aside" value="0" />
                  </ActionForm>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}

function LatestRun({ run }: { run: RunView }) {
  const flagged = run.pages.filter((p) => p.injection.length > 0);
  const skipped = run.pages.filter((p) => p.skipped);
  return (
    <div className="lg-scout-run" role="note">
      <p className="lg-tag">
        Latest run: {when(run.createdAt)}, by {run.createdBy}
      </p>
      <p>{summaryLine(run)}</p>
      {skipped.length > 0 && (
        <ul className="lg-hint lg-scout-skipped">
          {skipped.map((p) => (
            <li key={p.position}>
              {p.label}: {p.skipped}
            </li>
          ))}
        </ul>
      )}
      {flagged.length > 0 && (
        <div className="lg-brief-warn">
          <WarningIcon size={18} />
          <p>
            <strong>{flagged.length === 1 ? "One page" : `${flagged.length} pages`} tried to give the AI instructions</strong> ({flagged.map((p) => p.label).join(", ")}). Its
            suggestions still had to quote the page, but check them with care.
          </p>
        </div>
      )}
    </div>
  );
}

function ProspectCard({ prospect: p, workspaceId, actions }: Props & { prospect: Prospect }) {
  return (
    <li className="lg-scout-card">
      <div className="lg-scout-cardhead">
        <h3 className="lg-brief-title">
          <strong>{p.name}</strong>
        </h3>
        <p className="lg-brief-door lg-tag">{LANE_LABELS[p.lane]}</p>
      </div>
      {p.website && <p className="lg-hint">Website from the page&apos;s link: {p.website}</p>}
      <blockquote className="lg-brief-quote">
        <p className="lg-quote">&ldquo;{p.quote}&rdquo;</p>
        <footer>
          {p.pageUrl ? (
            <a href={p.pageUrl} target="_blank" rel="noopener noreferrer nofollow" className="lg-link">
              {p.pageLabel}
              <ExternalIcon size={14} className="ml-1 inline-block align-[-2px]" />
            </a>
          ) : (
            p.pageLabel
          )}
        </footer>
      </blockquote>
      {p.lookalikes.length > 0 && (
        <p className="lg-scout-flag">
          <DuplicateIcon size={16} />
          <span>
            Looks like{" "}
            {p.lookalikes.map((c, i) => (
              <span key={c.id}>
                {i > 0 && ", "}
                <Link href={`/${workspaceId}/companies/${c.id}`} className="lg-link">
                  {c.name}
                </Link>
              </span>
            ))}
            . Check before adding.
          </span>
        </p>
      )}
      {p.flagged && (
        <p className="lg-scout-flag">
          <WarningIcon size={16} />
          <span>Its page tried to give the AI instructions.</span>
        </p>
      )}
      <div className="lg-scout-acts">
        <Link href={`/${workspaceId}/companies/new?prospect=${encodeURIComponent(p.id)}`} className="lg-btn lg-btn-primary lg-btn-sm">
          Add as company
        </Link>
        <OverflowMenu
          label={`More actions for ${p.name}`}
          items={[
            {
              key: "aside",
              label: "Set aside",
              hint: "Hide it. You can bring it back.",
              action: actions.aside,
              fields: { workspaceId, prospectId: p.id, aside: "1" },
              successMessage: `${p.name} set aside.`,
              leaveRow: true,
            },
          ]}
        />
      </div>
    </li>
  );
}
