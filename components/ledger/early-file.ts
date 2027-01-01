"use client";

import { useEffect } from "react";

// A file chosen before the page was ready sits in its input, but the change event came too early for
// React to hear it. Sent again once, so it is read like a file chosen later.
export function useEarlyFile(inputId: string) {
  useEffect(() => {
    const input = document.getElementById(inputId);
    if (input instanceof HTMLInputElement && input.files?.length) input.dispatchEvent(new Event("change", { bubbles: true }));
  }, [inputId]);
}
