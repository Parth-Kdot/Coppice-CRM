"use client";

import { useRef } from "react";
import { AiNote } from "./ai-note";
import { SCREENS } from "./copy";
import { Pointer } from "./pointer";
import { useScene } from "./use-scene";

// 0: the email writes itself. 1: one line is underlined. 2: the note beside it pops out. 3: the line is
// cut. 4: nothing is flagged and the email is ready to open in the visitor's own inbox.
const HOLDS = [2300, 900, 3000, 900, 2600];

export function DraftScene() {
  const stage = useRef<HTMLDivElement>(null);
  const { step } = useScene(stage, HOLDS);
  const { title, body, to, subject, lines, flagged, last, flag, fixed, send } = SCREENS.drafts;
  return (
    <div ref={stage} id="ai" className="ld-show ld-show-draft" data-step={step}>
      <div className="ld-show-copy">
        <h3 className="ld-show-title">
          {title}
          <AiNote />
        </h3>
        <p className="ld-show-body">{body}</p>
      </div>
      <div className="ld-box ld-box-draft" aria-hidden="true">
        <div className="ld-mail">
          <p className="ld-mail-to">To {to}</p>
          <p className="ld-mail-subject">{subject}</p>
          <div className="ld-mail-body">
            {lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="ld-mail-flagged">
              <span>{flagged}</span>
            </p>
            <p>{last}</p>
          </div>
          <div className="ld-mail-foot">
            <span className="ld-mail-ok">{fixed}</span>
            <span className="ld-mail-send">
              {send}
              <Pointer />
            </span>
          </div>
        </div>
        <div className="ld-flag">
          <b>{flag.title}</b>
          <span>{flag.body}</span>
        </div>
      </div>
    </div>
  );
}
