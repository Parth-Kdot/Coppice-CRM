import { dayString } from "@/lib/dates";
import "../ledger/ledger.css";
import "./landing.css";
import "./mini.css";
import { AiSection } from "./ai";
import { Example } from "./example";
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

// The Coppice landing page at "/". Each section is its own client component with its own scroll
// choreography, cleaned up with gsap.context. Smooth scrolling (Lenis) runs on this page only.
export function Landing({ signedIn, demoBusy = false }: { signedIn: boolean; demoBusy?: boolean }) {
  // The example queue's dates, counted from today here on the server (see mini-data.ts).
  const rows = miniRows(dayString(new Date()));
  return (
    <div className="ld">
      <SmoothScroll />
      <LandingNav signedIn={signedIn} />
      <main>
        <Hero signedIn={signedIn} demoBusy={demoBusy} miniRows={rows}>
          <Proof />
        </Hero>
        <Problem />
        <Seasons miniRows={rows} />
        <Example />
        <AiSection />
        <Features />
        <WhoAndName />
        <Trust />
        <GetStarted />
      </main>
      <Final signedIn={signedIn} />
    </div>
  );
}
