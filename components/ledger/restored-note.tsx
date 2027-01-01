"use client";

import { useEffect } from "react";
import { useNotify } from "./providers";

// Restoring a deleted workspace opens it with ?restored=1: say so once, and take that off the address so
// a reload doesn't say it again.
export function RestoredNote({ name }: { name: string }) {
  const notify = useNotify();
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("restored")) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    notify(`${name} is restored.`);
  }, [name, notify]);
  return null;
}
