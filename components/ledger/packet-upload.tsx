"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AiRefusal } from "@/components/ledger/ai-refusal";
import { AiWait, useStoppable, type WaitStep } from "@/components/ledger/ai-wait";
import { useInDemo } from "@/components/ledger/demo-note";
import { useEarlyFile } from "@/components/ledger/early-file";
import { focusSoon } from "@/components/ledger/focus";
import { Tick } from "@/components/ledger/marks";
import { celebrate } from "@/components/ledger/motion-kit";
import { useNotify } from "@/components/ledger/providers";
import { ErrorLine } from "@/components/ledger/shared";
import { pdfFileProblem } from "@/lib/ai/pdf-limits";
import type { ActionResult } from "@/lib/validation";
import "./pages.css";
import "./facts.css";

// The FACT_EXTRACTION route in lib/ai/client.ts: 50 seconds for the first model, 90 in all.
const WAIT: readonly WaitStep[] = [
  { from: 0, say: "Reading the packet. This usually takes about half a minute." },
  { from: 30, say: "Still reading. A long packet can take close to a minute." },
  { from: 52, say: "Still reading. The first AI model was slow, so Coppice is trying another. It gives up at a minute and a half." },
];

// Facts the AI listed that couldn't be kept (over the length limit, or missing their quote or page).
const leftOutLine = (n: number) =>
  `${n === 1 ? "1 fact" : `${n} facts`} from the packet couldn't be kept (too long or incomplete). Add ${n === 1 ? "it" : "them"} by hand if you need ${n === 1 ? "it" : "them"}.`;

// A packet read is a big finish: once the fresh render puts its facts on the page, the list they
// wait in ("#facts-waiting", whose data-count changes) gets one celebrate(). Gives up after about
// a second and a half; the margin note has said it either way.
function celebrateNewFacts(before: string | undefined) {
  let frames = 0;
  const look = () => {
    const list = document.getElementById("facts-waiting");
    if (list && list.dataset.count !== before) return void celebrate(list);
    if (++frames < 90) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

// The packet upload: pick a PDF, then "Upload and read". The server reads the PDF and asks the AI for
// its facts, which can take a minute and a half, so the button and a written line say that it is working.
export function PacketUpload({
  workspaceId,
  action,
}: {
  workspaceId: string;
  action: (prev: ActionResult<{ leftOut: number }> | null, form: FormData) => Promise<ActionResult<{ leftOut: number }>>;
}) {
  const id = useId();
  const notify = useNotify();
  const demo = useInDemo();
  const { state, pending, stopped, start, stop } = useStoppable<{ leftOut: number }>(async (prev, form) => {
    const before = document.getElementById("facts-waiting")?.dataset.count;
    const result = await action(prev, form);
    if (result.ok) celebrateNewFacts(before);
    // The page re-renders once the facts are saved (the first upload's form moves under "Upload
    // another packet"), so the note lives in the message as well as under the button.
    if (result.ok) notify(`Packet read. Check the facts below.${result.data.leftOut > 0 ? ` ${leftOutLine(result.data.leftOut)}` : ""}`);
    return result;
  });
  // The chosen name belongs to the result it was chosen before: once the packet is read, it clears.
  // When the upload failed, the file stays chosen, so Try again (or Upload and read) sends it again.
  // A file the server would refuse (not a PDF, over 3.5 MB) is refused here, before it is sent.
  const [chosen, setChosen] = useState<{ name: string; after: typeof state; problem: string | null } | null>(null);
  const current = chosen && (chosen.after === state || (state !== null && !state.ok)) ? chosen : null;
  const name = current?.name ?? null;
  const problem = current?.problem ?? null;
  // Once the packet is read, the input lets go of the file, so picking the same file again (fixed
  // and re-exported under the same name) fires a change and is read again.
  const input = useRef<HTMLInputElement>(null);
  useEarlyFile(`${id}-file`);
  useEffect(() => {
    if (state?.ok && input.current) input.current.value = "";
  }, [state]);
  // Sent by hand rather than through the form's action, which would reset the form (and drop the
  // file) even when the upload fails. The last form is kept for Try again.
  const sent = useRef<FormData | null>(null);
  const send = (data: FormData) => {
    sent.current = data;
    void start(data);
  };
  // The button is disabled while the packet is read, so the browser drops focus to the page; when
  // the answer comes, focus goes to what it says.
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state && document.activeElement === document.body) focusSoon(() => result.current?.querySelector<HTMLElement>("p") ?? null);
  }, [state]);

  if (demo) {
    return (
      <p className="lg-hint lg-demoai">
        Uploading is off in the demo, so there is nothing to choose here. In your own workspace you pick your packet&apos;s PDF, AI lists the facts in it with the page
        each one came from, and you check them. The facts below are made up for the demo.
      </p>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(new FormData(e.currentTarget));
      }}
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div className="lg-filerow">
        <input
          ref={input}
          id={`${id}-file`}
          name="file"
          autoComplete="off"
          type="file"
          accept="application/pdf,.pdf"
          required
          disabled={pending}
          className="lg-file"
          aria-label="Sponsorship packet PDF"
          onChange={(e) => {
            const file = e.target.files?.[0];
            setChosen(file ? { name: file.name, after: state, problem: pdfFileProblem(file) } : null);
          }}
        />
        <label htmlFor={`${id}-file`} className="lg-btn">
          {name ? "Choose another PDF" : "Choose the packet PDF"}
        </label>
        <span className="lg-filename lg-muted" aria-live="polite">
          {name ?? "No file chosen"}
        </span>
        <button type="submit" className="lg-btn lg-btn-primary" disabled={pending || !name || problem !== null}>
          {pending ? "Working..." : "Upload and read"}
        </button>
      </div>
      {pending && <AiWait steps={WAIT} onStop={stop} />}
      {stopped && !pending && (
        <p className="lg-hint mt-3" role="status">
          You can carry on. If the packet still gets read, its facts appear below to check.
        </p>
      )}
      <div ref={result}>
        {state?.ok && !pending && (
          <p className="lg-ok mt-3" role="status">
            <Tick size={18} />
            Done. Check the facts below.
          </p>
        )}
        {state?.ok && !pending && state.data.leftOut > 0 && <p className="lg-muted mt-1">{leftOutLine(state.data.leftOut)}</p>}
        {problem && !pending && <ErrorLine>{problem}</ErrorLine>}
        {state && !state.ok && !pending && !problem && (
          <>
            <AiRefusal workspaceId={workspaceId}>{state.error}</AiRefusal>
            {/* Only when waiting can help: the AI messages that can clear on their own all say "Try again". */}
            {name && /try again/i.test(state.error) && (
              <p className="mt-2">
                <button type="button" className="lg-btn lg-btn-sm" onClick={() => sent.current && send(sent.current)}>
                  Try again
                  <span className="lg-sr"> with {name}</span>
                </button>
              </p>
            )}
          </>
        )}
      </div>
    </form>
  );
}
