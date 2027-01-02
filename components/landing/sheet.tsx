"use client";

import { useRef } from "react";
import { Ribbon } from "../ledger/marks";
import { SHEET } from "./copy";
import { useScene } from "./use-scene";

const HOLDS = [700, 1500, 0];

// Straight after the hero: what goes wrong in a shared sheet, and how Coppice fixes each part. Every row
// is one company, first as it sits in the sheet, then as it sits in Coppice. Once scrolled to, the three
// faults are circled, then the fixes come in beside them.
export function SheetCompare() {
  const stage = useRef<HTMLDivElement>(null);
  const { step } = useScene(stage, HOLDS, 1);
  return (
    <section id="why" className="ld-sec ld-sheet" aria-labelledby="sheet-title">
      <div className="ld-wrap">
        <h2 id="sheet-title" className="ld-h2">
          {SHEET.headline}
        </h2>
        <div ref={stage} className="ld-gaps" data-step={step}>
          <div className="ld-gaps-top" aria-hidden="true">
            <p className="ld-gaps-before">{SHEET.before}</p>
            <p className="ld-gaps-after">{SHEET.after}</p>
          </div>
          <ol>
            {SHEET.gaps.map((gap) => (
              <li key={gap.id} className="ld-gap">
                <div className="ld-gap-old">
                  <p className="ld-gap-cells">
                    <b>{gap.company}</b>
                    {gap.cells.map((cell, i) => (
                      <span key={i}>{cell}</span>
                    ))}
                  </p>
                  <p className="ld-gap-wrong">{gap.wrong}</p>
                </div>
                <div className="ld-gap-new">
                  <div>
                    <h3 className="ld-h3">{gap.fix}</h3>
                    <p>{gap.how}</p>
                  </div>
                  <Fixed id={gap.id} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

// The part of the app that closes the gap, as small as it can be drawn and still be read.
function Fixed({ id }: { id: string }) {
  if (id === "twice")
    return (
      <p className="ld-fix" aria-hidden="true">
        <Ribbon size="sm" />
        <span>
          <b>Taylor</b> until Dec 15
        </span>
      </p>
    );
  if (id === "slipped")
    return (
      <p className="ld-fix ld-fix-due" aria-hidden="true">
        <b>Due today</b>
        <span className="ld-fix-btn">Log outreach</span>
      </p>
    );
  return (
    <ul className="ld-fix ld-fix-log" aria-hidden="true">
      <li>
        <b>Dana</b> Call <span>Oct 3</span>
      </li>
      <li>
        <b>Riley</b> Email <span>Feb 2</span>
      </li>
    </ul>
  );
}
