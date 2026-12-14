"use client";

import { useRef } from "react";
import { DEMO } from "./copy";
import { Shot } from "./shot";

/* The launch video, shown in the hero as a large poster: a still of the demo workspace's queue with
   a play mark and its length. Pressing it opens the video in a native modal dialog. The video loads
   only when opened (preload none) and pauses when the dialog closes. */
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
      <button type="button" className="ld-vid" onClick={open} aria-haspopup="dialog">
        <span className="ld-vid-frame">
          <Shot image={{ src: DEMO.poster, width: 1600, height: 900, alt: "" }} sizes="(max-width: 900px) 92vw, 560px" className="ld-vid-img" priority />
          <span className="ld-vid-play" aria-hidden="true">
            <svg viewBox="0 0 16 16" focusable="false">
              <path d="M5 3.5v9l7.5-4.5z" />
            </svg>
          </span>
        </span>
        <span className="ld-vid-label">
          <span>{DEMO.label}</span>
          <span className="ld-vid-time">{DEMO.length}</span>
        </span>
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
          <video ref={video} className="ld-demo-video" src={DEMO.src} poster={DEMO.poster} controls playsInline preload="none" />
        </div>
      </dialog>
    </>
  );
}
