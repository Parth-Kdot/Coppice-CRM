import Link from "next/link";
import { SAMPLE_COUNT } from "@/lib/import-sample";
import { DueRows } from "./empty-state";
import { CheckIcon } from "./icons";

// The queue of a workspace with no companies yet (its heading is the page's h1). An empty queue with zero tiles says nothing about
// how to start, and you cannot log outreach before a company exists, so the whole queue gives way
// to this panel until the first company arrives.
//   Owner: two numbered steps that tick from real data: add your companies (import a spreadsheet, the
//   main button, or add one by hand, with the sample sheet under it for someone with no sheet to
//   hand), then invite officers (ticks once a second member or a pending invitation exists). Once
//   companies are in, what is left of them stays above the queue (setup-strip.tsx).
//   Officer: the same two ways in (anyone can add companies), without the invite step.
// Agents and AI are left for later (the tour and Settings offer them): one job on day one.
// The onboarding tour starts here (data-tour firstrun, firstrun-import, firstrun-add, firstrun-invite;
// also firstrun-sample). A link under the steps offers it too.

// What the page turns into, beside the steps on a wide screen. A picture only, so it is hidden from screen readers.
function QueuePicture() {
  return (
    <div className="lg-firstrun-pic" aria-hidden="true">
      <p className="lg-firstrun-picname">
        Your queue, once they&apos;re in <span>Example</span>
      </p>
      <div className="lg-firstrun-piccard">
        <DueRows />
      </div>
    </div>
  );
}

type StepAction = { href: string; label: string; tour: string; primary?: boolean };
type Step = { n: number; title: string; body: string; actions: StepAction[]; done: boolean };

export function FirstRun({ workspaceId, owner, invited, toured = false, hadSamples = false }: { workspaceId: string; owner: boolean; invited: boolean; toured?: boolean; hadSamples?: boolean }) {
  const base = `/${workspaceId}`;
  const tour = toured ? null : (
    <p className="lg-firstrun-tour">
      New here? <Link href={`${base}?tour=basics`}>Take the 2-minute tour.</Link>
    </p>
  );
  // Samples that were tried and removed are not offered again.
  const sample = hadSamples ? null : (
    <p className="lg-firstrun-sample">
      No sheet yet?{" "}
      <Link href={`${base}/import?sample=1`} className="lg-link" data-tour="firstrun-sample">
        Try {SAMPLE_COUNT} sample companies
      </Link>
      .
    </p>
  );

  if (!owner) {
    return (
      <div className="lg-firstrun-wrap">
        <section className="lg-firstrun" data-tour="firstrun" aria-labelledby="firstrun-title">
          <h1 id="firstrun-title" className="lg-h1 lg-firstrun-title" tabIndex={-1}>
            No companies yet
          </h1>
          <p className="lg-firstrun-lead">
            Add your sponsors and follow-ups show up here.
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
        <QueuePicture />
      </div>
    );
  }

  const steps: Step[] = [
    {
      n: 1,
      title: "Add your companies",
      body: "Upload your spreadsheet or paste it in.",
      actions: [
        { href: `${base}/import`, label: "Import your sheet", tour: "firstrun-import", primary: true },
        { href: `${base}/companies/new`, label: "Add one by hand", tour: "firstrun-add" },
      ],
      done: false,
    },
    {
      n: 2,
      title: "Invite officers",
      body: "So nobody emails the same sponsor twice.",
      actions: [{ href: `${base}/settings#set-members`, label: "Invite officers", tour: "firstrun-invite" }],
      done: invited,
    },
  ];

  return (
    <div className="lg-firstrun-wrap">
      <section className="lg-firstrun" data-tour="firstrun" aria-labelledby="firstrun-title">
        <h1 id="firstrun-title" className="lg-h1 lg-firstrun-title" tabIndex={-1}>
          Get your sponsor list in
        </h1>
        <p className="lg-firstrun-lead">
          Add your sponsors, then bring in your team.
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
              <div className="lg-firstrun-acts">
                {step.actions.map((action) => (
                  <Link key={action.tour} href={action.href} className={`lg-btn ${action.primary ? "lg-btn-primary" : ""}`} data-tour={action.tour}>
                    {action.label}
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ol>
        {tour}
      </section>
      <QueuePicture />
    </div>
  );
}
