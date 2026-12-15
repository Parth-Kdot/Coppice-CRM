import Link from "next/link";
import { SAMPLE_COUNT } from "@/lib/import-sample";
import { AiDraftIcon, CheckIcon } from "./icons";

// The queue of a workspace with no companies yet (its heading is the page's h1). An empty queue with zero tiles says nothing about
// how to start, and you cannot log outreach before a company exists, so the whole queue gives way
// to this panel until the first company arrives.
//   Owner: three numbered steps that tick from real data: import a spreadsheet (the main button,
//   with the sample sheet under it for someone with no sheet to hand), or add one company, then
//   invite officers (ticks once a second member or a pending invitation exists).
//   Officer: the same two ways in (anyone can add companies), without the invite step.
// Beside the steps (under them on a phone), two things worth knowing on day one: connecting your
// agents over MCP (Settings, Connect your agents), and Coppice's own AI features, which are off
// until an owner turns them on.
// The onboarding tour starts here (data-tour firstrun, firstrun-import, firstrun-add, firstrun-invite;
// also firstrun-sample, firstrun-agents and firstrun-ai). A link under the steps offers it too.

type Step = { n: number; title: string; body: string; href: string; action: string; done: boolean; primary?: boolean; tour: string };
export type FirstRunAi = "on" | "off" | "unavailable";

export function FirstRun({ workspaceId, owner, invited, ai }: { workspaceId: string; owner: boolean; invited: boolean; ai: FirstRunAi }) {
  const base = `/${workspaceId}`;
  const tour = (
    <p className="lg-firstrun-tour">
      New here? <Link href={`${base}?tour=basics`}>Take the 2-minute tour.</Link>
    </p>
  );
  const sample = (
    <p className="lg-firstrun-sample">
      No sheet to hand?{" "}
      <Link href={`${base}/import?sample=1`} className="lg-link" data-tour="firstrun-sample">
        Try it with {SAMPLE_COUNT} sample companies
      </Link>
      . They go through the same import, are marked as samples, and come off again in one step.
    </p>
  );

  const side = (
    <aside className="lg-firstrun-side" aria-label="Also worth knowing">
      <section className="lg-firstrun-card" aria-labelledby="firstrun-agents" data-tour="firstrun-agents">
        <h2 id="firstrun-agents" className="lg-h3">
          Connect your agents
        </h2>
        <p>
          Ask Claude, ChatGPT or any agent that supports MCP about your sponsors, and let it log outreach for you. It works with your
          permissions, and every change it makes carries its name.
        </p>
        <Link href={`${base}/settings#agents`} className="lg-link">
          Connect it in Settings
        </Link>
      </section>
      <section className="lg-firstrun-card" aria-labelledby="firstrun-ai" data-tour="firstrun-ai">
        <h2 id="firstrun-ai" className="lg-h3 lg-firstrun-aih">
          <AiDraftIcon size={18} />
          AI features
          <span className="lg-firstrun-aistate">{ai === "on" ? "On" : ai === "off" ? "Off" : "Not available"}</span>
        </h2>
        <p>Coppice&apos;s own AI: drafting emails from your fact sheet, Smart import for messy sheets, Ask Coppice and the Monday brief.</p>
        {ai === "on" ? (
          <p className="lg-hint">On for everyone in this workspace.</p>
        ) : ai === "unavailable" ? (
          <p className="lg-hint">AI isn&apos;t working on Coppice right now. Everything else works as usual.</p>
        ) : owner ? (
          <>
            <p className="lg-hint">Off until you turn it on, for everyone in this workspace. You can have AI on in one workspace you own.</p>
            <Link href={`${base}/settings#ai`} className="lg-link">
              Turn AI on in Settings
            </Link>
          </>
        ) : (
          <p className="lg-hint">AI is turned off for this workspace. An owner can turn it on in Settings.</p>
        )}
      </section>
    </aside>
  );

  if (!owner) {
    return (
      <div className="lg-firstrun-wrap">
        <section className="lg-firstrun" data-tour="firstrun" aria-labelledby="firstrun-title">
          <h1 id="firstrun-title" className="lg-h1 lg-firstrun-title" tabIndex={-1}>
            No companies yet
          </h1>
          <p className="lg-firstrun-lead">
            Anyone on the team can add them: import the sponsor spreadsheet, or add one company. Once they are in, the follow-ups that are due show up
            here.
          </p>
          <p className="lg-firstrun-actions">
            <Link href={`${base}/import`} className="lg-btn" data-tour="firstrun-import">
              Import a spreadsheet
            </Link>
            <Link href={`${base}/companies/new`} className="lg-btn lg-btn-primary" data-tour="firstrun-add">
              Add a company
            </Link>
          </p>
          {sample}
          {tour}
        </section>
        {side}
      </div>
    );
  }

  const steps: Step[] = [
    {
      n: 1,
      title: "Import your spreadsheet",
      body: "Bring in the sponsor list you already keep, as a .csv from Sheets or Excel. Possible duplicates wait for you to decide.",
      href: `${base}/import`,
      action: "Import",
      done: false,
      primary: true,
      tour: "firstrun-import",
    },
    { n: 2, title: "Or add one company", body: "Start small and add the rest later.", href: `${base}/companies/new`, action: "Add a company", done: false, tour: "firstrun-add" },
    {
      n: 3,
      title: "Invite officers",
      body: "They sign in with Google and claim companies, so nobody emails the same sponsor twice.",
      href: `${base}/settings#set-members`,
      action: "Invite",
      done: invited,
      tour: "firstrun-invite",
    },
  ];

  return (
    <div className="lg-firstrun-wrap">
      <section className="lg-firstrun" data-tour="firstrun" aria-labelledby="firstrun-title">
        <h1 id="firstrun-title" className="lg-h1 lg-firstrun-title" tabIndex={-1}>
          Get your sponsor list in
        </h1>
        <p className="lg-firstrun-lead">
          Three steps and your officers can start claiming companies. Once companies are in, this page becomes your queue: the follow-ups that are due,
          and who holds each one.
        </p>
        <ol className="lg-firstrun-steps" data-tour="firstrun-steps">
          {steps.map((step) => (
            <li key={step.n} className="lg-firstrun-step" data-done={step.done || undefined}>
              <span className="lg-firstrun-n" aria-hidden="true">
                {step.done ? <CheckIcon size={16} /> : step.n}
              </span>
              <div className="lg-firstrun-text">
                <h3 className="lg-firstrun-steptitle">
                  {step.title}
                  {step.done && <span className="lg-sr"> (done)</span>}
                </h3>
                <p className="lg-muted">{step.body}</p>
                {step.n === 1 && sample}
              </div>
              <Link href={step.href} className={`lg-btn ${step.primary ? "lg-btn-primary" : ""}`} data-tour={step.tour}>
                {step.action}
                {step.n === 3 && <span className="lg-sr"> officers</span>}
              </Link>
            </li>
          ))}
        </ol>
        {tour}
      </section>
      {side}
    </div>
  );
}
