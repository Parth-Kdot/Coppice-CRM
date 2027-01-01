import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { CHANGES, type Club } from "@/preview/changes";
import { PageLink } from "@/preview/link";
import { reviewMode } from "@/preview/mode";
import { numberOf, STOPS } from "@/preview/routes";
import "@/components/ledger/ledger.css";
import "@/preview/preview.css";

export const metadata: Metadata = { title: "Start the review", robots: { index: false } };

const LABEL: Record<Club, string> = { busy: "Open the busy club", empty: "Open the empty club", samples: "Open the club with samples", demo: "Open the demo club" };

// Google sign-in can't work on a preview's address, so this page opens throwaway clubs
// instead. Only in review mode (preview/mode.ts).
export default async function PreviewStartPage({ searchParams }: PageProps<"/preview-start">) {
  if (!reviewMode()) notFound();
  const search = await searchParams;
  const entry = CHANGES.find((c) => c.id === search.id);
  const going = entry ? `id=${entry.id}` : typeof search.stop === "string" && /^\d+$/.test(search.stop) ? `stop=${search.stop}` : "";
  const ask = entry?.club ?? (going.startsWith("stop=") ? STOPS[Number(search.stop)]?.club : null);
  const open = (club: Club | "all", label: string, where = going) => (
    <form action="/preview-start/open" method="post">
      <input type="hidden" name="club" value={club} />
      <input type="hidden" name="going" value={where} />
      <button type="submit" className={club === (ask ?? "all") ? "lg-btn lg-btn-primary" : "lg-btn"}>
        {label}
      </button>
    </form>
  );

  return (
    <main id="main" className="rv-page">
      <p className="rv-logo">
        <LogoMark size={36} /> Coppice
      </p>
      <h1 className="rv-h1">Review what changed</h1>
      <p>This is a working copy of Coppice with made-up clubs in it. Everything that changed has a red outline and a number. You can press anything; nothing here touches the real site.</p>
      {search.busy && (
        <p className="rv-warn" role="status">
          Many clubs were opened in the last few minutes. Wait a minute, then press the button again.
        </p>
      )}
      {going && (
        <p className="rv-warn" role="status">
          {entry ? `Change ${numberOf(entry)}, "${entry.title}", is inside a club.` : "The next page is inside a club."} {ask ? `Press “${LABEL[ask]}” and you go straight to it.` : "Open one and you go straight to it."}
        </p>
      )}
      {!ask && (
        <>
          {open("all", "Start the review", going || "stop=0")}
          <ol className="rv-how">
            <li>The button takes a few seconds, then opens the landing page.</li>
            <li>Point at a red number, or tap it, to read what changed. Scroll down for the rest of the page.</li>
            <li>Press “Next page” in the red box at the bottom. It makes {STOPS.length} stops and ends at the full list.</li>
          </ol>
        </>
      )}
      <h2>{ask ? "Open a club" : "Or open one club and look around"}</h2>
      <ul className="rv-starts">
        <li>
          <h3>A busy club, as its owner</h3>
          <p>A year of made-up outreach, a handoff under way, a duplicate and a deleted club to restore. Most changes show here.</p>
          {open("busy", LABEL.busy)}
        </li>
        <li>
          <h3>A brand-new club, as its owner</h3>
          <p>Nothing in it yet. Shows the welcome card and the first page.</p>
          {open("empty", LABEL.empty)}
        </li>
        <li>
          <h3>The same club with the sample companies in</h3>
          <p>Shows what a new owner sees next: setup, the sample tags, the tour and Import.</p>
          {open("samples", LABEL.samples)}
        </li>
        <li>
          <h3>The demo club</h3>
          <p>What a visitor gets from &ldquo;Try the demo workspace&rdquo;, with sample AI answers. It lasts 45 minutes.</p>
          {open("demo", LABEL.demo)}
        </li>
      </ul>
      <p className="rv-links">
        <PageLink to="/changes">List of every change</PageLink> <PageLink to="/">Landing page</PageLink>{" "}
        <PageLink to="/preview-start/sample">Practice sheet for Import</PageLink>
      </p>
    </main>
  );
}
