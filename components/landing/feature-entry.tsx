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
} from "../ledger/icons-engraved";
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

// One feature card: the icon, the title and its one line. The long paragraph waits behind a
// "More about this" button at every width, so the grid stays short. Opened, it takes a full row under
// the cards (the card and the paragraph are separate cells of the grid), so its neighbours keep
// their height.
export function Entry({ item }: { item: FeatureItem }) {
  const Icon = ICONS[item.icon as keyof typeof ICONS];
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="ld-entry-item">
      <div className="ld-entry" data-open={open}>
        <Icon size={40} className="ld-entry-icon" />
        <div>
          <h3 className="ld-h3 ld-entry-title">{item.title}</h3>
          <p className="ld-entry-short">{item.short}</p>
          {"tag" in item && item.tag ? <span className="ld-entry-tag">{item.tag}</span> : null}
          <button type="button" className="ld-entry-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
            {open ? FEATURES.lessDetail : FEATURES.moreDetail}
          </button>
        </div>
      </div>
      <p id={id} className="ld-entry-long" hidden={!open}>
        <b>{item.title}.</b> {item.detail}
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

