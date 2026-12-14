import { dayString } from "@/lib/dates";
import "../ledger/ledger.css";
import "./landing.css";
import "./mini.css";
import { AgentsSection } from "./agents";
import { AiSection } from "./ai";
import { Features } from "./features";
import { Final } from "./final";
import { Hero } from "./hero";
import { miniRows } from "./mini-data";
import { LandingNav } from "./nav";
import { Problem } from "./problem";
import { Proof } from "./proof";
import { Seasons } from "./seasons";
import { SmoothScroll } from "./smooth";
import { GetStarted } from "./start";
import { Trust, WhoAndName } from "./story";

// Who is looking at the page: a stranger, someone inside a throwaway demo copy, or a signed-in
// member. A demo visitor is signed out as far as the buttons go: they still need to sign in.
export type Visitor = "guest" | "demo" | "member";

// The Coppice landing page at "/". Each section is its own client component with its own scroll
// choreography, cleaned up with gsap.context. Smooth scrolling (Lenis) runs on this page only.
export function Landing({ visitor, demoBusy = false }: { visitor: Visitor; demoBusy?: boolean }) {
  // The example queue's dates, counted from today here on the server (see mini-data.ts).
  const rows = miniRows(dayString(new Date()));
  return (
    <div className="ld">
      <SmoothScroll />
      <LandingNav signedIn={visitor === "member"} />
      <main>
        <Hero visitor={visitor} demoBusy={demoBusy} miniRows={rows}>
          <Proof />
        </Hero>
        <Problem />
        <Seasons miniRows={rows} />
        <AiSection />
        <AgentsSection />
        <Features />
        <WhoAndName />
        <Trust />
        <GetStarted />
      </main>
      <Final visitor={visitor} />
    </div>
  );
}
