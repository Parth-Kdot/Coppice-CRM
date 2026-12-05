"use client";

import { useRef } from "react";
import { DEMO } from "./copy";

/* A quiet text button under the hero's main buttons that opens the launch video in a native modal dialog.
   The video loads only when opened (preload none) and pauses when the dialog closes. */
export function DemoVideo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  const open = () => {
    dialog.current?.showModal();
    void video.current?.play().catch(() => {});
  };
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className="ld-demo-btn" onClick={open}>
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M5 3.5v9l7.5-4.5z" />
        </svg>
        {DEMO.label}
      </button>
      <dialog
        ref={dialog}
        className="ld-demo"
        aria-label={DEMO.title}
        onClose={() => video.current?.pause()}
        onClick={(event) => {
          if (event.target === dialog.current) close();
        }}
      >
        <div className="ld-demo-in">
          <div className="ld-demo-bar">
            <p className="ld-demo-title">{DEMO.title}</p>
            <button type="button" className="lg-btn" onClick={close}>
              {DEMO.close}
            </button>
          </div>
          <video
            ref={video}
            className="ld-demo-video"
            src={DEMO.src}
            poster={DEMO.poster}
            controls
            playsInline
            preload="none"
          />
        </div>
      </dialog>
    </>
  );
}
