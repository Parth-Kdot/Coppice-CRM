"use client";

import { useSyncExternalStore } from "react";
import { COMMON_ZONES, tidyZone, zoneLabel } from "@/lib/time-zones";

// Nothing to subscribe to: the browser's zone and its list of zones don't change while a page is open.
// The server draws the page without them, and they are filled in once it is running.
const never = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// The New workspace form's guess at the club's time zone. An owner can change it later in Settings.
export function BrowserZoneField() {
  return <input type="hidden" name="timeZone" value={useSyncExternalStore(never, browserZone, () => "")} />;
}

// Every zone this browser knows apart from the common ones, sorted by place. Worked out once.
let others: [string, string][] | null = null;
const NONE: [string, string][] = [];
function otherZones() {
  if (others) return others;
  const common = new Set(COMMON_ZONES.map(([zone]) => zone));
  const all = [...new Set(Intl.supportedValuesOf("timeZone").map(tidyZone))].filter((zone) => !common.has(zone));
  return (others = all.map((zone): [string, string] => [zone, zoneLabel(zone)]).sort((a, b) => a[1].localeCompare(b[1], "en-US")));
}

export function TimeZoneSelect({ value }: { value: string }) {
  const rest = useSyncExternalStore(never, otherZones, () => NONE);
  const listed = COMMON_ZONES.some(([zone]) => zone === value);
  return (
    <select name="timeZone" defaultValue={value} className="lg-select" aria-label="Time zone">
      {!listed && <option value={value}>{zoneLabel(value)}</option>}
      <optgroup label="United States">
        {COMMON_ZONES.map(([zone, label]) => (
          <option key={zone} value={zone}>
            {label}
          </option>
        ))}
      </optgroup>
      {rest.length > 0 && (
        <optgroup label="Everywhere else">
          {rest
            .filter(([zone]) => zone !== value)
            .map(([zone, label]) => (
              <option key={zone} value={zone}>
                {label}
              </option>
            ))}
        </optgroup>
      )}
    </select>
  );
}
