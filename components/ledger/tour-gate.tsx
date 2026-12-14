"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type { TourName } from "@/lib/onboarding-steps";
import type { TourProps } from "./tour";

// Decides whether the onboarding tour loads at all. The tour itself (tour.tsx and its stylesheet)
// is fetched with next/dynamic only when the basics are due at this full page load, or when the
// account menu asks for a tour with ?tour=basics or ?tour=ai, so ordinary page loads pay nothing.
// The ?tour= request is read here; the tour takes it off the address with its first move.
const Tour = dynamic(() => import("./tour").then((m) => m.Tour), { ssr: false });

export type TourGateProps = Omit<TourProps, "autoStart" | "request" | "offerAi"> & {
  // The basics are due for this person in this workspace (lib/onboarding-steps.ts basicsPending).
  pending: boolean;
};

export function TourGate({ pending, ...props }: TourGateProps) {
  const params = useSearchParams();
  const asked = params.get("tour");
  const tour: TourName | null = asked === "basics" || asked === "ai" ? asked : null;

  // Due at the first load only: once the layout is up, a later change never opens it by itself.
  // A brand-new workspace (no companies yet) opens it too: its cards then point at the setup steps
  // and draw what isn't there yet, and the last one sends an owner to import (lib/onboarding-steps.ts).
  const [autoStart] = useState(pending);
  // The basics are finished but the AI tour, offered on their last card, was neither taken nor put
  // off (the page was reloaded on that card): it stays on offer as the small pill until it is.
  const [offerAi] = useState(
    !pending && !props.empty && props.progress.basicsDone && !props.progress.aiDone && !props.progress.aiDismissed && props.aiConfigured && props.aiOn,
  );
  const [request, setRequest] = useState<{ tour: TourName; id: number } | null>(null);
  const [seen, setSeen] = useState<TourName | null>(null);
  if (tour !== seen) {
    setSeen(tour);
    if (tour) setRequest({ tour, id: (request?.id ?? 0) + 1 });
  }

  if (!autoStart && !request && !offerAi) return null;
  return <Tour {...props} autoStart={autoStart} request={request} offerAi={offerAi} />;
}
