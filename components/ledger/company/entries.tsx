"use client";

import { useState, useTransition, type ReactNode } from "react";
import { unmarkReply } from "@/app/(app)/[workspaceId]/companies/actions";
import type { Channel, Stage, Via } from "@/generated/prisma/enums";
import { CHANNEL_LABELS } from "@/lib/channels";
import type { ReplyChoice } from "@/lib/companies";
import { formatYmd, type Dates } from "@/lib/dates";
import { STAGE_LABELS } from "@/lib/stages";
import { boardYear } from "../board-year";
import { Disclosure } from "../disclosure";
import { focusSoon } from "../focus";
import { TurnoverRule } from "../marks";
import { ReplyPrompt } from "../reply-prompt";
import { Empty } from "../shared";
import { useConfirm, useNotify } from "../providers";
import { MoreLink, ShowMore } from "../show-more";
import { useDates } from "../time-zone";
import { Clamp } from "./block";
import "../company.css";
import "../templates.css";

// The outreach log and the history: dated entries, newest first, with the double rule where one
// board's entries end and an older board's begin.

// "Nov 21", with the year when it isn't this year ("Nov 21, 2025"), and the time when two entries
// of the same list share a day.
function dateLabel({ dayString, day, timeOfDay }: Dates, date: Date, thisYear: number, withTime: boolean): string {
  const year = dayString(date).slice(0, 4);
  const text = Number(year) === thisYear ? day(date) : `${day(date)}, ${year}`;
  return withTime ? `${text}, ${timeOfDay(date)}` : text;
}

const followUpLabel = (dates: Dates, date: Date, thisYear: number) => {
  const ymd = dates.followUpDay(date);
  return Number(ymd.slice(0, 4)) === thisYear ? formatYmd(ymd) : `${formatYmd(ymd)}, ${ymd.slice(0, 4)}`;
};

// The date column: month and day stay together (a year may drop to the next line on a phone) and, when two entries
// share a day, the time on its own smaller line beneath it, so a narrow column never breaks mid-date.
function DateCell({ label }: { label: string }) {
  const at = label.search(/, \d{1,2}:\d{2}\s?[AP]M$/);
  const day = (at < 0 ? label : label.slice(0, at)).replace(/ (?!\d{4}$)/g, "\u00a0");
  return at < 0 ? (
    <>{day}</>
  ) : (
    <>
      <span className="lg-entryday">{day}</span>
      <span className="lg-entrytime">{label.slice(at + 2).replace(/ /g, "\u00a0")}</span>
    </>
  );
}
function sharedDays(dates: Date[], { dayString }: Dates): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const d of dates) {
    const k = dayString(d);
    if (seen.has(k)) shared.add(k);
    seen.add(k);
  }
  return shared;
}

// via: ASSISTANT when the person's AI assistant logged it through the MCP server.
export type OutreachData = {
  id: string;
  channel: Channel;
  note: string | null;
  sentAt: Date;
  aiDraftId: string | null;
  gotReply: boolean;
  via?: Via;
  sender: { name: string };
  template: { name: string } | null;
};

// Where one board's entries end and an older board's begin: the double rule, drawn at the top of
// the first older entry (newest first, so the board above it has ended).
function turnoverBefore({ timeZone }: Dates, at: Date, newer: Date | undefined): ReactNode {
  if (!newer || boardYear(newer, timeZone).start === boardYear(at, timeZone).start) return null;
  return <TurnoverRule endsYear={boardYear(at, timeZone).long} />;
}

// Where "Undo" can be offered: the company page, for whoever holds the company (or the owner when
// nobody does). The page decides (canUnmarkReply).
type Unmark = { workspaceId: string; companyId: string };

// "Undo", beside an entry's "Got the reply" badge: asks first, then takes the mark off
// (lib/claims.ts unmarkReply), so a reply marked on the wrong entry can be moved to the right one.
// The button goes with the mark, so the block's heading takes focus.
function UnmarkReply({ unmark, outreachId, label }: { unmark: Unmark; outreachId: string; label: string }) {
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();
  const notify = useNotify();
  const go = async (button: HTMLButtonElement) => {
    const ok = await confirm({
      message: "Take the reply mark off this entry? Stats will stop counting it as a reply.",
      confirmLabel: "Unmark",
      cancelLabel: "Keep",
    });
    if (!ok) {
      button.focus();
      return;
    }
    startTransition(async () => {
      const form = new FormData();
      form.set("workspaceId", unmark.workspaceId);
      form.set("companyId", unmark.companyId);
      form.set("outreachId", outreachId);
      const result = await unmarkReply(null, form);
      if (!result.ok) {
        notify(result.error, "error");
        button.focus();
        return;
      }
      notify("Reply mark taken off.");
      focusSoon("#outreach-h");
    });
  };
  return (
    <button
      type="button"
      className="lg-linkbtn lg-unmark"
      disabled={pending}
      aria-label={`Undo the reply mark on the ${label} entry`}
      title="Not the reply? Take the mark off"
      onClick={(e) => void go(e.currentTarget)}
    >
      Undo
    </button>
  );
}

// One ledger line: the date in the margin, then who, how and the note.
function OutreachEntry({ o, label, turnover, unmark }: { o: OutreachData; label: string; turnover: ReactNode; unmark?: Unmark }) {
  const by = [o.sender.name, CHANNEL_LABELS[o.channel], o.aiDraftId ? "from an AI draft" : null, o.template ? `used ${o.template.name}` : null].filter(Boolean).join(" · ");
  return (
    <li className="lg-entry" data-entry-id={o.id}>
      {turnover}
      <div className="lg-entryline">
        <time className="lg-entrydate" dateTime={o.sentAt.toISOString()}>
          <DateCell label={label} />
        </time>
        <div className="lg-entrybody">
          <p className="lg-entryby">
            {o.gotReply && (
              <span className="lg-entryflags">
                <span className="lg-badge lg-replied">Got the reply</span>
                {unmark && <UnmarkReply unmark={unmark} outreachId={o.id} label={label} />}
              </span>
            )}
            {by}
            {o.via === "ASSISTANT" && <span className="lg-via">via agent</span>}
          </p>
          {o.note && <Clamp text={o.note} className="lg-entrynote" />}
        </div>
      </div>
    </li>
  );
}

const toChoice = (o: OutreachData): ReplyChoice => ({
  id: o.id,
  sentAt: o.sentAt,
  channel: o.channel,
  senderName: o.sender.name,
  templateName: o.template?.name ?? null,
  aiDrafted: o.aiDraftId !== null,
  note: o.note,
  gotReply: o.gotReply,
});

// One "Mark which one got the reply" link for a company in a reply stage, opening the same question
// a stage move asks (ReplyPrompt), over the latest ten entries. On a Declined company the link asks
// whether they wrote back at all, and the question opens in the Declined wording with nothing picked.
function MarkReply({ workspaceId, companyId, companyName, outreach, declined }: { workspaceId: string; companyId: string; companyName: string; outreach: OutreachData[]; declined: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="lg-markreply">
        <button type="button" className="lg-linkbtn" onClick={() => setOpen(true)}>
          {declined ? "Did they write back? Mark the entry they answered" : "Mark which one got the reply"}
        </button>
      </p>
      {open && (
        <ReplyPrompt
          workspaceId={workspaceId}
          companyId={companyId}
          companyName={companyName}
          choices={outreach.slice(0, 10).map(toChoice)}
          declined={declined}
          onDone={() => {
            setOpen(false);
            // The link goes once an entry is marked, so the block's heading takes focus.
            focusSoon("#outreach-h");
          }}
        />
      )}
    </>
  );
}

// `older`: the page was asked for older entries (?outreach=all). The "Show more" link then stays in
// place as "Showing all 200.", so the focus it had lands there instead of on <body>.
function OutreachList({
  outreach,
  total,
  thisYear,
  olderHref,
  older = false,
  unmark,
}: {
  outreach: OutreachData[];
  total: number;
  thisYear: number;
  olderHref: string;
  older?: boolean;
  unmark?: Unmark;
}) {
  const dates = useDates();
  const shared = sharedDays(outreach.map((o) => o.sentAt), dates);
  return (
    <>
      <ShowMore initial={5} label="outreach entries" as="ol" listClassName="lg-entries">
        {outreach.map((o, i) => (
          <OutreachEntry key={o.id} o={o} label={dateLabel(dates, o.sentAt, thisYear, shared.has(dates.dayString(o.sentAt)))} turnover={turnoverBefore(dates, o.sentAt, outreach[i - 1]?.sentAt)} unmark={unmark} />
        ))}
      </ShowMore>
      {(total > outreach.length || older) && (
        <>
          {total > outreach.length && (
            <p className="lg-hint lg-older">
              Showing the latest {outreach.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")}.
            </p>
          )}
          <MoreLink href={olderHref} shown={outreach.length} total={total} step={400} cap={500} />
        </>
      )}
    </>
  );
}

export function OutreachBlock({
  workspaceId,
  companyId,
  companyName,
  outreach,
  total,
  thisYear,
  olderHref,
  older,
  canMarkReply,
  canUnmarkReply = false,
  declined = false,
  emptyHint,
}: {
  workspaceId: string;
  companyId: string;
  companyName: string;
  // Under "No outreach logged yet.": what to do next, which depends on who holds the company (the
  // page decides). Nothing on a closed or archived company.
  emptyHint?: ReactNode;
  outreach: OutreachData[];
  total: number;
  thisYear: number;
  olderHref: string;
  older: boolean;
  canMarkReply: boolean;
  // "Undo" on marked entries, in any stage: only for the holder, or the owner when nobody holds it.
  canUnmarkReply?: boolean;
  // The company is Declined, so the mark link uses the Declined wording.
  declined?: boolean;
}) {
  return (
    <section className="lg-block" id="outreach" aria-labelledby="outreach-h">
      <h2 id="outreach-h" className="lg-bh" tabIndex={-1}>
        Outreach
        {total > 0 && <span className="lg-bh-count">{total.toLocaleString("en-US")}</span>}
      </h2>
      {outreach.length === 0 ? (
        <Empty kind="outreach">
          <p className="lg-empty-title">No outreach logged yet.</p>
          {emptyHint && <p>{emptyHint}</p>}
        </Empty>
      ) : (
        <>
          {canMarkReply && !outreach.some((o) => o.gotReply) && <MarkReply workspaceId={workspaceId} companyId={companyId} companyName={companyName} outreach={outreach} declined={declined} />}
          <OutreachList outreach={outreach} total={total} thisYear={thisYear} olderHref={olderHref} older={older} unmark={canUnmarkReply ? { workspaceId, companyId } : undefined} />
        </>
      )}
    </section>
  );
}

type ChangeData = { id: string; fromStage: Stage; toStage: Stage; changedAt: Date; via?: Via; changedBy: { name: string } };

function StageMoves({ changes, total, thisYear, olderHref, older }: { changes: ChangeData[]; total: number; thisYear: number; olderHref: string; older: boolean }) {
  const dates = useDates();
  const shared = sharedDays(changes.map((c) => c.changedAt), dates);
  if (changes.length === 0) return <p className="lg-muted">No stage moves yet.</p>;
  return (
    <>
      <ShowMore initial={10} label="stage moves" as="ol" listClassName="lg-entries lg-history">
        {changes.map((s, i) => (
          <li key={s.id} className="lg-entry">
            {turnoverBefore(dates, s.changedAt, changes[i - 1]?.changedAt)}
            <div className="lg-entryline">
              <time className="lg-entrydate" dateTime={s.changedAt.toISOString()}>
                <DateCell label={dateLabel(dates, s.changedAt, thisYear, shared.has(dates.dayString(s.changedAt)))} />
              </time>
              <p className="lg-entrybody">
                {s.changedBy.name} moved it from {STAGE_LABELS[s.fromStage]} to {STAGE_LABELS[s.toStage]}
                {s.via === "ASSISTANT" && <span className="lg-via">via agent</span>}
              </p>
            </div>
          </li>
        ))}
      </ShowMore>
      {(total > changes.length || older) && (
        <>
          {total > changes.length && (
            <p className="lg-hint lg-older">
              Showing the latest {changes.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")}.
            </p>
          )}
          <MoreLink href={olderHref} shown={changes.length} total={total} step={450} cap={500} />
        </>
      )}
    </>
  );
}

type FollowUpData = { id: string; fromAt: Date | null; toAt: Date | null; changedAt: Date; via?: Via; changedBy: { name: string } };

// Each move of the next follow-up date, newest first, in the stage moves' style: "Dana moved the
// follow-up to Dec 4 (was Nov 30)", or "Dana set the follow-up to Dec 4" when there was no date
// before, or "Dana removed the follow-up (was Dec 4)". The dates are calendar days in the workspace's time zone, with the year when it isn't this year.
function FollowUpMoves({ changes, total, thisYear, olderHref, older }: { changes: FollowUpData[]; total: number; thisYear: number; olderHref: string; older: boolean }) {
  const dates = useDates();
  const shared = sharedDays(changes.map((c) => c.changedAt), dates);
  return (
    <>
      <ShowMore initial={10} label="follow-up date changes" as="ol" listClassName="lg-entries lg-history">
        {changes.map((f, i) => (
          <li key={f.id} className="lg-entry">
            {turnoverBefore(dates, f.changedAt, changes[i - 1]?.changedAt)}
            <div className="lg-entryline">
              <time className="lg-entrydate" dateTime={f.changedAt.toISOString()}>
                <DateCell label={dateLabel(dates, f.changedAt, thisYear, shared.has(dates.dayString(f.changedAt)))} />
              </time>
              <p className="lg-entrybody">
                {f.toAt === null
                  ? `${f.changedBy.name} removed the follow-up${f.fromAt ? ` (was ${followUpLabel(dates, f.fromAt, thisYear)})` : ""}`
                  : f.fromAt
                  ? `${f.changedBy.name} moved the follow-up to ${followUpLabel(dates, f.toAt, thisYear)} (was ${followUpLabel(dates, f.fromAt, thisYear)})`
                  : `${f.changedBy.name} set the follow-up to ${followUpLabel(dates, f.toAt, thisYear)}`}
                {f.via === "ASSISTANT" && <span className="lg-via">via agent</span>}
              </p>
            </div>
          </li>
        ))}
      </ShowMore>
      {(total > changes.length || older) && (
        <>
          {total > changes.length && (
            <p className="lg-hint lg-older">
              Showing the latest {changes.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")}.
            </p>
          )}
          <MoreLink href={olderHref} shown={changes.length} total={total} step={450} cap={500} />
        </>
      )}
    </>
  );
}

// "Stage changes" ("Stage and follow-up changes" once a date has moved), collapsed at the bottom with its count: the stage moves, the follow-up date moves
// (`followUps`, a section only once there is one), and for an archived company the outreach log too
// (`outreach`), since nothing else on its page is in play. The count adds up everything it can list.
export function HistoryBlock({
  changes,
  total,
  thisYear,
  olderHref,
  followUps,
  outreach,
  defaultOpen = false,
}: {
  changes: ChangeData[];
  total: number;
  thisYear: number;
  olderHref: string;
  followUps?: { list: FollowUpData[]; total: number };
  outreach?: { list: OutreachData[]; total: number; olderHref: string; older: boolean };
  defaultOpen?: boolean;
}) {
  const followUpTotal = followUps?.total ?? 0;
  const count = total + followUpTotal + (outreach?.total ?? 0);
  const withFollowUps = followUps !== undefined && followUps.list.length > 0;
  // Nothing has moved yet: no empty "Stage changes 0" row at the foot of the page.
  if (count === 0) return null;
  return (
    <Disclosure summary={withFollowUps ? "Stage and follow-up changes" : "Stage changes"} count={count} id="history" defaultOpen={defaultOpen} className="lg-codisc">
      {outreach && (
        <>
          <h3 className="lg-h3 lg-subhead">Outreach</h3>
          {outreach.list.length === 0 ? (
            <p className="lg-muted">No outreach logged.</p>
          ) : (
            <OutreachList outreach={outreach.list} total={outreach.total} thisYear={thisYear} olderHref={outreach.olderHref} older={outreach.older} />
          )}
        </>
      )}
      {(outreach || withFollowUps) && <h3 className="lg-h3 lg-subhead">Stage moves</h3>}
      <StageMoves changes={changes} total={total} thisYear={thisYear} olderHref={olderHref} older={defaultOpen} />
      {withFollowUps && (
        <>
          <h3 className="lg-h3 lg-subhead">Follow-up date changes</h3>
          <FollowUpMoves changes={followUps.list} total={followUps.total} thisYear={thisYear} olderHref={olderHref} older={defaultOpen} />
        </>
      )}
    </Disclosure>
  );
}
