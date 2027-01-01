"use client";

import { getImageProps } from "next/image";
import { useRef, useState } from "react";
import { DEMO } from "./copy";

/* The launch video, shown in the hero as a large poster: a close crop of the demo workspace's queue
   (the Monday brief and the first rows), with a play mark in the corner so the text stays readable,
   and the video's length under it. A phone gets a tighter crop of the same page, so the words are
   still large enough to read at its width. Pressing it opens the video in a native modal dialog. The
   video and its own poster load only when opened, and it pauses when the dialog closes. */
function Poster() {
  const common = { alt: "", priority: true, quality: 75 } as const;
  const {
    props: { srcSet: phone },
  } = getImageProps({ ...common, ...DEMO.posterPhone, sizes: "92vw" });
  const { props } = getImageProps({ ...common, ...DEMO.posterWide, sizes: "(max-width: 900px) 92vw, 580px" });
  // getImageProps adds style="color:transparent", which the strict style-src policy blocks; the CSS sizes it.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { style, ...rest } = props;
  return (
    <picture>
      <source media="(max-width: 640px)" srcSet={phone} sizes="92vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <img {...rest} className="ld-vid-img" />
    </picture>
  );
}

export function DemoVideo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  // A closed dialog's video would still download its poster, so it gets one on the first opening.
  const [opened, setOpened] = useState(false);

  const open = () => {
    setOpened(true);
    dialog.current?.showModal();
    void video.current?.play().catch(() => {});
  };
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className="ld-vid" onClick={open} aria-haspopup="dialog">
        <span className="ld-vid-frame">
          <Poster />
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
          <video ref={video} className="ld-demo-video" src={DEMO.src} poster={opened ? DEMO.posterWide.src : undefined} controls playsInline preload="none">
            <track kind="captions" srcLang="en" label="English" src={DEMO.captions} />
          </video>
        </div>
      </dialog>
    </>
  );
}
