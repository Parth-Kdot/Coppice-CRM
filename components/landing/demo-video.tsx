"use client";

import { getImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";
import { DEMO } from "./copy";
import { REDUCED_MOTION } from "./motion";

/* The film in the hero. It plays by itself, without sound, as soon as the page opens, and loops. Under it
   sits its own first frame, which is what shows until the video is ready, and for anyone whose browser
   won't play it or who asked for less motion: they get a Play button. "Full screen" opens it larger in
   a dialog. */
function Poster() {
  const { props } = getImageProps({ alt: "", priority: true, quality: 75, ...DEMO.poster, sizes: "(max-width: 900px) 92vw, 700px" });
  // getImageProps adds style="color:transparent", which the strict style-src policy blocks; the CSS sizes it.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { style, ...rest } = props;
  // eslint-disable-next-line jsx-a11y/alt-text, @next/next/no-img-element
  return <img {...rest} className="ld-vid-img" />;
}

export function DemoVideo() {
  const loop = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  // True from the first frame on, so the still never comes back when the film is paused.
  const [started, setStarted] = useState(false);
  // A closed dialog's video would still download its poster, so it gets one on the first opening.
  const [opened, setOpened] = useState(false);
  const wanted = useRef(true);

  const play = () => {
    const video = loop.current;
    if (!video) return;
    // React leaves `muted` off the server's HTML, and a browser only starts a silent video by itself.
    video.muted = true;
    void video.play().catch(() => {});
  };

  useEffect(() => {
    const video = loop.current;
    if (!video) return;
    if (window.matchMedia(REDUCED_MOTION).matches) {
      wanted.current = false;
      return;
    }
    // It plays while it is on screen and rests while it isn't.
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) video.pause();
      else if (wanted.current) play();
    }, { threshold: 0.2 });
    seen.observe(video);
    return () => seen.disconnect();
  }, []);

  const toggle = () => {
    wanted.current = !playing;
    if (playing) loop.current?.pause();
    else play();
  };
  const open = () => {
    setOpened(true);
    loop.current?.pause();
    dialog.current?.showModal();
    void film.current?.play().catch(() => {});
  };
  const close = () => dialog.current?.close();

  return (
    <>
      <div className="ld-vid" data-started={started}>
        <Poster />
        <video
          ref={loop}
          className="ld-vid-loop"
          src={DEMO.src}
          muted
          loop
          playsInline
          preload="auto"
          aria-label={DEMO.label}
          onPlaying={() => {
            setStarted(true);
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
        />
        <button type="button" className="ld-vid-sound" onClick={open} aria-haspopup="dialog">
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
          </svg>
          {DEMO.watch}
        </button>
        <button type="button" className="ld-vid-toggle" onClick={toggle} aria-label={playing ? DEMO.pause : DEMO.play}>
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d={playing ? "M4.5 3h2.4v10H4.5zM9.1 3h2.4v10H9.1z" : "M5 3v10l8-5z"} />
          </svg>
        </button>
      </div>
      <dialog
        ref={dialog}
        className="ld-demo"
        aria-label={DEMO.title}
        onClose={() => {
          film.current?.pause();
          if (wanted.current) play();
        }}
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
          <video ref={film} className="ld-demo-video" src={DEMO.src} poster={opened ? DEMO.poster.src : undefined} controls playsInline muted loop preload="none" />
        </div>
      </dialog>
    </>
  );
}
