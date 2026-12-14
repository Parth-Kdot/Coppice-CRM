import { dayString } from "@/lib/dates";
import "../ledger/ledger.css";
import "./landing.css";
import "./mini.css";
import { AgentsSection } from "./agents";
import { Features } from "./features";
import { Final } from "./final";
import { Hero } from "./hero";
import { miniRows } from "./mini-data";
import { LandingNav } from "./nav";
import { Problem } from "./problem";
import { Proof } from "./proof";
import { Screens } from "./screens";
import { Seasons } from "./seasons";
import { SmoothScroll } from "./smooth";
import { GetStarted } from "./start";
import { Trust } from "./story";

// Who is looking at the page: a stranger, someone inside a throwaway demo copy, or a signed-in
// member. A demo visitor is signed out as far as the buttons go: they still need to sign in.
export type Visitor = "guest" | "demo" | "member";

// The Coppice landing page at "/". The order: the hero with the launch video, the agents section
// (connecting assistants over MCP, and the design philosophy), real screenshots of the app, the
// year in seasons, the sheet it replaces, features, trust, setup and the
// closing call with the name. Each section with motion is a client component with its own scroll
// choreography, cleaned up with gsap.context. Smooth scrolling (Lenis) runs on this page only.
export function Landing({ visitor, demoBusy = null }: { visitor: Visitor; demoBusy?: string | null }) {
  // The example queue's dates in the seasons scene, counted from today here on the server (see mini-data.ts).
  const rows = miniRows(dayString(new Date()));
  return (
    <div className="ld">
      <SmoothScroll />
      <LandingNav signedIn={visitor === "member"} />
      <main>
        <Hero visitor={visitor} demoBusy={demoBusy}>
          <Proof />
        </Hero>
        <AgentsSection />
        <Screens />
        <Seasons miniRows={rows} />
        <Problem />
        <Features />
        <Trust />
        <GetStarted />
      </main>
      <Final visitor={visitor} />
    </div>
  );
}
