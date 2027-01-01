"use client";

import { useEffect, useRef, useState } from "react";
import { SHOOTS_MANY, Stool } from "../brand/stool";
import { SCREENS } from "./copy";
import { REDUCED_MOTION } from "./motion";
import { useScene } from "./use-scene";

const HOLDS = [3600, 3400, 3800, 3800];
// The year, July to June, as the recap's first card draws it: how tall each month stands out of 100.
const MONTHS = [3, 14, 52, 100, 61, 34, 30, 26, 22, 12, 8, 4];

// The Time Capsule, across the whole page: the recap plays itself like a story, one big card at a time,
// with its neighbours waiting on either side. The bars at the top are buttons.
export function CapsuleScene() {
  const stage = useRef<HTMLElement>(null);
  const { step, jump, running } = useScene(stage, HOLDS, 2);
  const { eyebrow, title, body, cards } = SCREENS.capsule;
  return (
    <section ref={stage} id="capsule" className="ld-cap" aria-labelledby="capsule-title" data-card={step} data-running={running}>
      <div className="ld-wrap ld-cap-in">
        <div className="ld-cap-copy">
          <p className="ld-eyebrow">{eyebrow}</p>
          <h2 id="capsule-title" className="ld-h2">
            {title}
          </h2>
          <p>{body}</p>
        </div>
        <div className="ld-story">
          <ol className="ld-story-bars">
            {cards.map((card, i) => (
              <li key={card.id}>
                <button type="button" aria-label={card.kicker} aria-current={i === step} data-past={i < step} onClick={() => jump(i, i)}>
                  <i />
                </button>
              </li>
            ))}
          </ol>
          <div className="ld-story-deck">
            {cards.map((card, i) => (
              <article key={card.id} className="ld-story-card" data-id={card.id} data-at={["past", "now", "next"][i - step + 1] ?? "away"} aria-hidden={i !== step}>
                <p className="ld-story-kicker">{card.kicker}</p>
                <p className="ld-story-big">{"to" in card && card.to ? <Count to={card.to} run={i === step} suffix={card.suffix} /> : card.big}</p>
                <p className="ld-story-line">{card.line}</p>
                {card.id === "month" && (
                  <svg className="ld-story-months" viewBox="0 0 240 104" aria-hidden="true" focusable="false">
                    {MONTHS.map((h, m) => (
                      <rect key={m} x={m * 20 + 3} y={104 - h} width="14" height={h} rx="2" data-peak={h === 100} data-m={m} />
                    ))}
                  </svg>
                )}
                {card.id === "replies" && (
                  <svg className="ld-story-ring" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
                    <circle cx="64" cy="64" r="52" />
                    <circle cx="64" cy="64" r="52" pathLength="100" strokeDasharray="67 100" transform="rotate(-90 64 64)" />
                  </svg>
                )}
                {"names" in card && card.names && (
                  <ul className="ld-story-names">
                    {card.names.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                )}
                {card.id === "next" && <Stool shoots={SHOOTS_MANY} className="ld-story-stool" />}
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// A number that counts up each time its card comes round. Without motion it is simply there.
function Count({ to, run, suffix = "" }: { to: number; run: boolean; suffix?: string }) {
  const [shown, setShown] = useState(to);
  useEffect(() => {
    if (!run || window.matchMedia(REDUCED_MOTION).matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      setShown(Math.round(to * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      setShown(to);
    };
  }, [run, to]);
  return (
    <>
      {shown}
      {suffix}
    </>
  );
}
