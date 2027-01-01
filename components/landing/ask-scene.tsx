"use client";

import { useRef } from "react";
import { AiNote } from "./ai-note";
import { SCREENS } from "./copy";
import { useScene } from "./use-scene";

// Three questions, each in three steps: asked, thinking, answered. The questions are buttons too, so a
// visitor can ask them.
const HOLDS = [700, 800, 3800, 700, 800, 3800, 700, 800, 3800];

export function AskScene() {
  const stage = useRef<HTMLDivElement>(null);
  const { step, jump } = useScene(stage, HOLDS, 2);
  const { title, body, questions, claim } = SCREENS.ask;
  const at = Math.floor(step / 3);
  const phase = step % 3;
  const question = questions[at];
  return (
    <div ref={stage} className="ld-show ld-show-ask">
      <div className="ld-show-copy">
        <h3 className="ld-show-title">
          {title}
          <AiNote />
        </h3>
        <p className="ld-show-body">{body}</p>
        <ul className="ld-asks">
          {questions.map((q, i) => (
            <li key={q.ask}>
              <button type="button" className="ld-askbtn" aria-pressed={i === at} onClick={() => jump(i * 3, i * 3 + 2)}>
                {q.ask}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="ld-box ld-box-ask">
        <div key={at} className="ld-chatlog" data-phase={phase}>
          <p className="ld-chatlog-you">{question.ask}</p>
          <div className="ld-chatlog-reply">
            <p className="ld-chatlog-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </p>
            <div className="ld-chatlog-answer">
              <p>{question.answer}</p>
              <ul>
                {question.rows.map((row) => (
                  <li key={row.name}>
                    <span>
                      <b>{row.name}</b>
                      <small>{row.note}</small>
                    </span>
                    {"held" in row ? <em>{row.held}</em> : at < 2 ? <em className="ld-chatlog-claim">{claim}</em> : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
