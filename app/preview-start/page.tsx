import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { CHANGES } from "@/preview/changes";
import { PageLink } from "@/preview/link";
import { reviewMode } from "@/preview/mode";
import { numberOf } from "@/preview/routes";
import "@/components/ledger/ledger.css";
import "@/preview/preview.css";

export const metadata: Metadata = { title: "Start the review", robots: { index: false } };

// Google sign-in can't work on a preview's address, so this page opens the app three other ways. Only in
// review mode (preview/mode.ts); each of the last two buttons makes its own throwaway club.
export default async function PreviewStartPage({ searchParams }: PageProps<"/preview-start">) {
  if (!reviewMode()) notFound();
  const search = await searchParams;
  const entry = CHANGES.find((c) => c.id === search.id);
  const going = entry ? `id=${entry.id}` : typeof search.stop === "string" && /^\d+$/.test(search.stop) ? `stop=${search.stop}` : "";
  const club = (kind: "empty" | "busy") => (
    <form action="/preview-start/open" method="post">
      <input type="hidden" name="club" value={kind} />
      <input type="hidden" name="going" value={going} />
      <button type="submit" className={kind === "busy" ? "lg-btn lg-btn-primary" : "lg-btn"}>
        {kind === "busy" ? "Open the busy club" : "Open the empty club"}
      </button>
    </form>
  );

  return (
    <main id="main" className="rv-page">
      <p className="rv-logo">
        <LogoMark size={36} /> Coppice
      </p>
      <h1 className="rv-h1">Start the review</h1>
      <p>Everything that changed is outlined in red, with a number. Google sign-in doesn&apos;t work on this copy, so pick a club to look around in.</p>
      {search.busy && (
        <p className="rv-warn" role="status">
          Several clubs were opened in the last few minutes. Wait a minute, then press the button again.
        </p>
      )}
      {going && (
        <p className="rv-warn" role="status">
          {entry ? `Change ${numberOf(entry)}, "${entry.title}", is inside a club. Open one and you go straight to it.` : "The next pages are inside a club. Open one to carry on."}
        </p>
      )}
      <ul className="rv-starts">
        <li>
          <h2>A busy club, as its owner</h2>
          <p>A year of made-up outreach, a handoff under way, a duplicate and a deleted club to restore. Start here: most changes show in it.</p>
          {club("busy")}
        </li>
        <li>
          <h2>A brand-new club, as its owner</h2>
          <p>Nothing in it yet. Shows the first page, the sample companies, the tour and Import.</p>
          {club("empty")}
        </li>
        <li>
          <h2>The demo club</h2>
          <p>What a visitor gets from &ldquo;Try the demo workspace&rdquo; on the landing page, with sample AI answers.</p>
          <form action="/try" method="post">
            <button type="submit" className="lg-btn">
              Open the demo club
            </button>
          </form>
        </li>
      </ul>
      <p className="rv-links">
        <PageLink to="/changes">List of every change</PageLink> <PageLink to="/preview-start/go?stop=0">Walk through every page</PageLink> <PageLink to="/">Landing page</PageLink>{" "}
        <PageLink to="/preview-start/sample">Practice sheet for Import</PageLink>
      </p>
    </main>
  );
}
