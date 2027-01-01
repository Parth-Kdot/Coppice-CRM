"use client";

import { useEffect } from "react";

// The Features link leads to a folded list, so following it (from the nav, or from an address that
// ends in #features) opens the list. Closing it again by hand still works.
export function OpenFeatures() {
  useEffect(() => {
    const open = () => {
      const list = document.querySelector<HTMLDetailsElement>("#features > details");
      if (list) list.open = true;
    };
    const onHash = () => {
      if (window.location.hash === "#features") open();
    };
    // A second press of the link changes no address, so the press itself is heard too, before the
    // smooth scroll measures where to go.
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href="#features"]')) open();
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
  return null;
}
