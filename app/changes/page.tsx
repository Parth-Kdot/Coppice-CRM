import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CHANGES, type Change, type Club } from "@/preview/changes";
import { PageLink } from "@/preview/link";
import { reviewMode } from "@/preview/mode";
import { isVisible, linkTo, numberOf } from "@/preview/routes";
import "@/components/ledger/ledger.css";
import "@/preview/preview.css";

export const metadata: Metadata = { title: "Every change", robots: { index: false } };

const CLUB: Record<Club, string> = { busy: "busy club", empty: "empty club", samples: "club with samples", demo: "demo club" };
const anchor = (area: string) => area.toLowerCase().replace(/[^a-z]+/g, "-");

// The summary at the top, for someone who reads only this.
const IN_SHORT: [string, string][] = [
  ["Landing page", "It starts with the trouble a shared sheet causes, shows readable pictures of the app, and its main button goes straight to Google."],
  ["Starting a club", "The first page has two steps, sample companies give you something to work on, and a short list stays until a teammate joins."],
  ["Import", "It reads messy sheets: title rows, wide sheets, pasted cells, odd statuses, duplicates and do-not-contact rows. It asks where it isn't sure."],
  ["Daily work", "You can change or remove a follow-up date without logging outreach, claims show at once, and your note is kept if someone else takes the company."],
  ["AI", "Drafts read better and show first, with the fact check after. You can stop waiting, and every screen says what it costs and what leaves Coppice."],
  ["Time Capsule", "Steps tick themselves, you can skip the calendar, and the numbers count only what is really there."],
  ["Agents", "Steps for each app, a shorter permission page, and no agent can delete anything for good."],
  ["Your data", "Export to CSV, a time zone for each club, seven days to restore a deleted club, and a way to delete your account."],
  ["Speed and security", "Tabs you have visited open at once. Sign-in tables are locked down, Google tokens are encrypted, and saving and AI have fair limits."],
];

// Every entry of the manifest by area, the unseen ones included.
export default async function ChangesPage({ searchParams }: PageProps<"/changes">) {
  if (!reviewMode()) notFound();
  const { end } = await searchParams;
  const areas = [...new Set(CHANGES.map((c) => c.area))];
  const seen = CHANGES.filter(isVisible).length;

  return (
    <main id="main" className="rv-page rv-page-wide">
      <h1 className="rv-h1">What changed overnight</h1>
      {end && (
        <p className="rv-warn" role="status">
          That was the last page with changes.
        </p>
      )}
      <p>
        {CHANGES.length} changes: {seen} you can see, {CHANGES.length - seen} behind the scenes. The numbers match the red tags.
      </p>
      <p className="rv-links">
        <PageLink to="/preview-start">Open a club</PageLink> <PageLink to="/preview-start/go?stop=0">Walk through the pages</PageLink> <PageLink to="/preview-start/sample">Practice sheet for Import</PageLink>
      </p>
      <h2>In short</h2>
      <ul className="rv-short">
        {IN_SHORT.map(([title, text]) => (
          <li key={title}>
            <strong>{title}.</strong> {text}
          </li>
        ))}
      </ul>
      <h2>All of it, by page</h2>
      <nav aria-label="Areas">
        <ul className="rv-areas">
          {areas.map((area) => (
            <li key={area}>
              <a href={`#${anchor(area)}`}>{area}</a> {CHANGES.filter((c) => c.area === area).length}
            </li>
          ))}
        </ul>
      </nav>
      {areas.map((area) => (
        <section key={area} id={anchor(area)} className="rv-area">
          <h2>{area}</h2>
          <ul className="rv-list">
            {CHANGES.filter((c) => c.area === area).map((c) => (
              <Row key={c.id} change={c} />
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

function Row({ change }: { change: Change }) {
  const seen = isVisible(change);
  return (
    <li data-kind={change.kind}>
      <span className="rv-num">{numberOf(change)}</span>
      <div>
        <h3>
          {change.title} <span className="rv-kind">{change.kind}</span>
        </h3>
        <p>{change.detail}</p>
        {change.reach && <p className="rv-reach">{change.reach}</p>}
        {seen && (
          <p>
            <PageLink to={linkTo(change)} label={`See it: ${change.title}`}>
              See it
            </PageLink>
            {change.club && <span className="rv-reach"> in the {CLUB[change.club]}</span>}
          </p>
        )}
      </div>
    </li>
  );
}
