"use client";

import { useRef } from "react";
import { PHILOSOPHY } from "./copy";
import { Pointer } from "./pointer";
import { useScene } from "./use-scene";

// 0: the suggestion arrives. 1: the pointer goes to Confirm. 2: pressed, and stamped with a person's name.
const HOLDS = [1300, 1000, 3200];

// The design philosophy from the launch talk, in a band of its own: the two sentences as large as the page
// gets, and one suggestion waiting until a person confirms it.
export function Philosophy() {
  const root = useRef<HTMLElement>(null);
  const { step } = useScene(root, HOLDS, 3);
  const { eyebrow, headline, body, card } = PHILOSOPHY;
  return (
    <section ref={root} id="philosophy" className="ld-philo" aria-labelledby="philo-title" data-step={step}>
      <div className="ld-wrap ld-philo-in">
        <div>
          <p className="ld-eyebrow">{eyebrow}</p>
          <h2 id="philo-title" className="ld-philo-title">
            {headline.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </h2>
          <p className="ld-philo-body">{body}</p>
        </div>
        <div className="ld-philo-card" aria-hidden="true">
          <p className="ld-philo-from">{card.from}</p>
          <p className="ld-philo-what">{card.what}</p>
          <p className="ld-philo-acts">
            <b>
              {card.yes}
              <Pointer />
            </b>
            <span>{card.no}</span>
          </p>
          <p className="ld-philo-stamp">{card.done}</p>
        </div>
      </div>
    </section>
  );
}
