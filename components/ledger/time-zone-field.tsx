"use client";

import { useState, useSyncExternalStore } from "react";
import { ActionForm } from "@/components/action-form";
import { COMMON_ZONES, tidyZone, zoneLabel, zoneParts } from "@/lib/time-zones";
import type { ActionResult } from "@/lib/validation";

// Nothing to subscribe to: the browser's zone and its list of zones don't change while a page is open.
// The server draws the page without them, and they are filled in once it is running.
const never = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// The New workspace form's guess at the club's time zone. An owner can change it later in Settings.
export function BrowserZoneField() {
  return <input type="hidden" name="timeZone" value={useSyncExternalStore(never, browserZone, () => "")} />;
}

// Every zone this browser knows apart from the common ones, by region and sorted by place. Worked out once.
type Region = { region: string; zones: [zone: string, place: string][] };
let others: Region[] | null = null;
const NONE: Region[] = [];
function otherZones() {
  if (others) return others;
  const common = new Set(COMMON_ZONES.map(([zone]) => zone));
  const regions = new Map<string, Region["zones"]>();
  for (const zone of new Set(Intl.supportedValuesOf("timeZone").map(tidyZone))) {
    if (common.has(zone)) continue;
    const { region, place } = zoneParts(zone);
    regions.set(region, [...(regions.get(region) ?? []), [zone, place]]);
  }
  const byName = (a: string, b: string) => a.localeCompare(b, "en-US");
  return (others = [...regions]
    .map(([region, zones]) => ({ region, zones: zones.sort((a, b) => byName(a[1], b[1])) }))
    .sort((a, b) => byName(a.region, b.region)));
}

function TimeZoneSelect({ value }: { value: string }) {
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
      {rest.map(({ region, zones }) => (
        <optgroup key={region} label={region}>
          {zones
            .filter(([zone]) => zone !== value)
            .map(([zone, place]) => (
              <option key={zone} value={zone}>
                {place}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

// Settings > Time zone. Moving the club far enough changes what day it is there, and then the note beside
// Save says so.
export function TimeZoneForm({ workspaceId, value, action }: { workspaceId: string; value: string; action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult<{ today: string | null }>> }) {
  const [saved, setSaved] = useState("Saved.");
  return (
    <ActionForm
      action={async (prev, form) => {
        const result = await action(prev, form);
        if (!result.ok) return result;
        setSaved(result.data.today ? `Saved. Today is now ${result.data.today} in this workspace.` : "Saved.");
        return { ok: true, data: undefined };
      }}
      submitLabel="Save"
      submitAriaLabel="Save time zone"
      successMessage={saved}
      savedNote
      className="lg-setrow lg-zoneform"
      focusAfter=".lg-zoneform button[type=submit]"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <TimeZoneSelect key={value} value={value} />
    </ActionForm>
  );
}
