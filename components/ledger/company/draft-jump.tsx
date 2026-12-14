"use client";

import { useEffect } from "react";
import { focusSoon } from "../focus";
import { AiDraftIcon } from "../icons";
import { prefersReducedMotion } from "../motion-kit";

// "Draft an email" beside Move to, near the top of the company page: the drafter itself sits under
// both pages (it needs the width for two letters), so this brings it up and puts the keyboard on
// its first choice. A plain link to #draft-email, so it works before the script loads; a link
// that arrives with #draft-email does the same.
const FIRST_CHOICE = '#draft-email input[name="kind"]:checked';

export function DraftJump() {
  useEffect(() => {
    if (window.location.hash === "#draft-email") focusSoon(FIRST_CHOICE);
  }, []);
  return (
    <a
      href="#draft-email"
      className="lg-btn lg-btn-sm lg-draftjump"
      data-tour="draft-jump"
      onClick={(event) => {
        const target = document.getElementById("draft-email");
        if (!target) return;
        event.preventDefault();
        history.replaceState(null, "", "#draft-email");
        target.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
        focusSoon(FIRST_CHOICE);
      }}
    >
      <AiDraftIcon size={16} />
      Draft an email
    </a>
  );
}
