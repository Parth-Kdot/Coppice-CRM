"use client";

import {
  EngravedAsk,
  EngravedBoard,
  EngravedBrief,
  EngravedClaim,
  EngravedDraft,
  EngravedFacts,
  EngravedImport,
  EngravedLog,
  EngravedPlug,
  EngravedQueue,
  EngravedScout,
  EngravedSeal,
  EngravedSheet,
  EngravedStats,
  EngravedWeek,
} from "../ledger/icons";
import Link from "next/link";
import { useId, useState } from "react";
import { FEATURES } from "./copy";

// One icon per row and none repeated, so each feature reads as its own thing at a glance.
const ICONS = {
  claim: EngravedClaim,
  queue: EngravedQueue,
  board: EngravedBoard,
  log: EngravedLog,
  import: EngravedImport,
  facts: EngravedFacts,
  draft: EngravedDraft,
  stats: EngravedStats,
  smart: EngravedSheet,
  brief: EngravedBrief,
  assistants: EngravedPlug,
  ask: EngravedAsk,
  capsule: EngravedSeal,
  scout: EngravedScout,
  monday: EngravedWeek,
} as const;

type FeatureItem = (typeof FEATURES.items)[number];

// One feature row. On a phone the long paragraph waits behind a "More" button, so the list
// stays short; everywhere else the button is hidden and the paragraph is always there.
export function Entry({ item }: { item: FeatureItem }) {
  const Icon = ICONS[item.icon as keyof typeof ICONS];
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="ld-entry" data-open={open}>
      <Icon size={48} className="ld-entry-icon" />
      <div>
        <h3 className="ld-h3 ld-entry-title">{item.title}</h3>
        <p className="ld-entry-short">{item.short}</p>
        {"tag" in item && item.tag ? <span className="ld-entry-tag">{item.tag}</span> : null}
        <button type="button" className="ld-entry-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          {open ? FEATURES.lessDetail : FEATURES.moreDetail}
        </button>
      </div>
      <p id={id} className="ld-entry-long">
        {item.detail}
        {"href" in item && item.href ? (
          <>
            {" "}
            <Link href={item.href} prefetch={false} className="ld-entry-link">
              {item.linkLabel}
            </Link>
          </>
        ) : null}
      </p>
    </li>
  );
}

