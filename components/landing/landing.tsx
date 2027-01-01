import "../ledger/ledger.css";
import "./landing.css";
import { codeModeCost } from "@/lib/agent/code-mode";
import { AgentsSection } from "./agents";
import { Final } from "./final";
import { Hero } from "./hero";
import { LandingNav } from "./nav";
import { Proof } from "./proof";
import { Screens } from "./screens";
import { Seasons } from "./seasons";
import { SheetCompare } from "./sheet";
import { SmoothScroll } from "./smooth";
import { GetStarted } from "./start";
import { Trust } from "./story";

// Who is looking at the page: a stranger, someone inside a throwaway demo copy, or a signed-in
// member. A demo visitor is signed out as far as the buttons go: they still need to sign in.
export type Visitor = "guest" | "demo" | "member";

// The Coppice landing page at "/". The order: the hero with the launch video, what goes wrong in a
// shared sheet and what Coppice does about it, the year in seasons, real screenshots of the app with
// the full feature list folded under them, the optional agents section, trust, setup with the FAQ, and the closing call with the name. Every example on the page
// is the demo club, Northfield Motorsport. Each section with motion is a client component with its own
// scroll choreography, cleaned up with gsap.context. Smooth scrolling (Lenis) runs on this page only.
export function Landing({ visitor, demoBusy = null }: { visitor: Visitor; demoBusy?: string | null }) {
  return (
    <div className="ld">
      <SmoothScroll />
      <LandingNav signedIn={visitor === "member"} />
      <main>
        <Hero visitor={visitor} demoBusy={demoBusy}>
          <Proof />
        </Hero>
        <SheetCompare />
        <Seasons />
        <Screens visitor={visitor} />
        <AgentsSection cost={codeModeCost()} />
        <Trust />
        <GetStarted />
      </main>
      <Final visitor={visitor} />
    </div>
  );
}
