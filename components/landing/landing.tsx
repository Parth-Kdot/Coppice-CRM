import "../ledger/ledger.css";
import "./landing.css";
import "./scenes.css";
import { AgentsSection } from "./agents";
import { Final } from "./final";
import { Hero } from "./hero";
import { LandingNav } from "./nav";
import { Philosophy } from "./philosophy";
import { Proof } from "./proof";
import { Screens } from "./screens";
import { Seasons } from "./seasons";
import { SheetCompare } from "./sheet";
import { SmoothScroll } from "./smooth";
import { GetStarted } from "./start";
import { Trust } from "./story";

// Who is looking at the page: a guest, or a signed-in member. Someone with a demo copy is a guest too:
// they still need to sign in, and the demo button finds their copy again.
export type Visitor = "guest" | "member";

// The Coppice landing page at "/". The order: the hero with the launch video, what goes wrong in a
// shared sheet and what Coppice does about it, the year in seasons, the app in
// four moving scenes and a grid of the rest, agents, the design philosophy, trust, setup with the FAQ,
// and the closing call with the name. Every example on the page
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
        <AgentsSection />
        <Philosophy />
        <Trust />
        <GetStarted />
      </main>
      <Final visitor={visitor} />
    </div>
  );
}
