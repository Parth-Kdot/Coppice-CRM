"use client";

import { createContext, useContext, type ReactNode } from "react";
import { datesIn, DEFAULT_TIME_ZONE, type Dates } from "@/lib/dates";

// The workspace's time zone, for client components that write a date. The workspace's layout sets it,
// so the server's first draw and the browser always agree, whatever zone the browser is in.
const TimeZone = createContext(DEFAULT_TIME_ZONE);

export function TimeZoneProvider({ timeZone, children }: { timeZone: string; children: ReactNode }) {
  return <TimeZone value={timeZone}>{children}</TimeZone>;
}

export const useDates = (): Dates => datesIn(useContext(TimeZone));
