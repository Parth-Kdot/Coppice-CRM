"use client";

import { useRef } from "react";
import { Ribbon } from "../ledger/marks";
import { SCREENS } from "./copy";
import { Pointer } from "./pointer";
import { useScene } from "./use-scene";

// Steps 0 to 2: the pointer picks up a card and drops it in the next column. Steps 3 to 5: it tries a
// card a teammate holds, and the card says whose it is.
const HOLDS = [900, 1000, 2200, 700, 900, 3400];

export function BoardScene() {
  const stage = useRef<HTMLDivElement>(null);
  const { step, jump } = useScene(stage, HOLDS);
  const { title, columns, moves, hero, held, others } = SCREENS.board;
  const part = step < 3 ? 0 : 1;
  return (
    <div ref={stage} className="ld-show ld-show-board" data-step={step} data-part={part}>
      <div className="ld-show-copy">
        <h3 className="ld-show-title">{title}</h3>
        <ol className="ld-moves">
          {moves.map((move, i) => (
            <li key={move.title}>
              <button type="button" className="ld-move" aria-pressed={part === i} onClick={() => jump(i * 3, i * 3 + 2)}>
                <b>{move.title}</b>
                <span>{move.body}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="ld-box ld-box-board" aria-hidden="true">
        {columns.map((column, c) => (
          <div key={column} className="ld-bcol" data-c={c}>
            <p className="ld-bcol-h">{column}</p>
            {c === 0 && (
              <div className="ld-bslot">
                <div className="ld-bcard ld-bcard-hero" data-held={step === 1} data-moved={step >= 2}>
                  <b>{hero.name}</b>
                  <i>{hero.note}</i>
                  <span className="ld-bchip ld-bchip-you">
                    <Ribbon size="sm" />
                    {hero.chip}
                  </span>
                  <Pointer />
                </div>
              </div>
            )}
            {c === 1 && (
              <>
                <div className="ld-bslot ld-bslot-to" />
                <div className="ld-bcard ld-bcard-held" data-tried={step >= 4} data-refused={step === 5}>
                  <b>{held.name}</b>
                  <i>{held.note}</i>
                  <span className="ld-bchip">{held.chip}</span>
                  <Pointer />
                  <span className="ld-brefusal">{held.refusal}</span>
                </div>
              </>
            )}
            {others[c].map((name) => (
              <div key={name} className="ld-bcard ld-bcard-quiet">
                <b>{name}</b>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
