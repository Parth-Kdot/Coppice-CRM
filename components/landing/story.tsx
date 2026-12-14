"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { TRUST } from "./copy";

// A closed accordion in the trust section. The panel is inert while closed, so nothing in it can take focus.
function Accordion({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="ld-priv">
      <h3 className="ld-priv-h">
        <button type="button" className="ld-priv-q" aria-expanded={open} aria-controls={`${id}-p`} onClick={() => setOpen((v) => !v)}>
          <span>
            {title}
            {note && <span className="ld-priv-note">{note}</span>}
          </span>
          <span className="ld-faq-plus" aria-hidden="true" />
        </button>
      </h3>
      <div className="lg-disclose" data-open={open}>
        <div className="lg-disclose-inner">
          <div id={`${id}-p`} inert={!open}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

// Trust: the heading across the top, the four choices the team made two to a row under it, and
// the privacy notes under them. The notes open on request so the section stays short. A body may hold blank lines, which become
// separate paragraphs.
export function Trust() {
  return (
    <section id="trust" className="ld-sec ld-trust" aria-labelledby="trust-title">
      <div className="ld-wrap">
        <div className="ld-grid ld-trust-grid">
          <header className="ld-trust-head">
            <h2 id="trust-title" className="ld-h2">
              {TRUST.headline}
            </h2>
          </header>
          <div className="ld-trust-body">
            <ul className="ld-trust-list">
              {TRUST.items.map((item) => (
                <li key={item.title}>
                  <h3 className="ld-h3">{item.title}</h3>
                  {item.body.split("\n\n").map((para) => (
                    <p key={para}>{para}</p>
                  ))}
                </li>
              ))}
            </ul>

            <div className="ld-priv-wrap">
              <Accordion title={TRUST.privacyTitle}>
                <ul className="ld-priv-list">
                  {TRUST.privacyShort.map((item) => (
                    <li key={item.title}>
                      <h4>{item.title}</h4>
                      <p>{item.body}</p>
                    </li>
                  ))}
                </ul>
                <p className="ld-priv-more">
                  <Link href="/privacy#every-detail-by-feature">{TRUST.privacyMore}</Link>
                </p>
              </Accordion>

              {TRUST.coming.length > 0 && (
                <Accordion title={TRUST.comingTitle} note={TRUST.comingNote}>
                  <ul className="ld-coming">
                    {TRUST.coming.map((item) => (
                      <li key={item.title}>
                        <span className="ld-coming-tag">{item.tag}</span>
                        <div>
                          <p className="ld-coming-title">{item.title}</p>
                          <p>{item.body}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Accordion>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
