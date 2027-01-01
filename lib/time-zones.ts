import { DEFAULT_TIME_ZONE, isTimeZone } from "@/lib/dates";

// The zones offered first in Settings, by the names people in the United States use for them.
export const COMMON_ZONES: [zone: string, label: string][] = [
  ["America/New_York", "Eastern time (New York)"],
  [DEFAULT_TIME_ZONE, "Eastern time (Indiana)"],
  ["America/Chicago", "Central time (Chicago)"],
  ["America/Denver", "Mountain time (Denver)"],
  ["America/Phoenix", "Mountain time, no daylight saving (Phoenix)"],
  ["America/Los_Angeles", "Pacific time (Los Angeles)"],
  ["America/Anchorage", "Alaska time (Anchorage)"],
  ["Pacific/Honolulu", "Hawaii time (Honolulu)"],
];

// Browsers list some places by a name they have since changed. The identifier is saved as it is; only
// what people read is today's name.
const RENAMED: Record<string, string> = {
  Asmera: "Asmara",
  Coral_Harbour: "Atikokan",
  Enderbury: "Kanton",
  Calcutta: "Kolkata",
  Katmandu: "Kathmandu",
  Kiev: "Kyiv",
  Rangoon: "Yangon",
  Saigon: "Ho Chi Minh City",
  Truk: "Chuuk",
  Ponape: "Pohnpei",
  Faeroe: "Faroe Islands",
  Godthab: "Nuuk",
};

// Browsers still call Indiana's zone by its old name. One spelling is kept, so the list shows it once.
export const tidyZone = (zone: string) => (zone === "America/Indianapolis" || zone === "America/Fort_Wayne" ? DEFAULT_TIME_ZONE : zone);

// "America/Argentina/Buenos_Aires" is "Buenos Aires, Argentina" in the region "America".
export function zoneParts(zone: string): { region: string; place: string } {
  const [region, ...places] = zone.split("/").map((part) => (RENAMED[part] ?? part).replaceAll("_", " "));
  return places.length === 0 ? { region: "Other", place: region } : { region, place: places.reverse().join(", ") };
}

// The same as one line, where no region heads it: "Buenos Aires, Argentina (America)".
export function zoneLabel(zone: string): string {
  const common = COMMON_ZONES.find(([name]) => name === zone);
  if (common) return common[1];
  const { region, place } = zoneParts(zone);
  return region === "Other" ? place : `${place} (${region})`;
}

// A zone a browser reported for a new workspace: the zone itself, or undefined when it is missing or not a
// place (then the workspace keeps the default, and an owner can change it in Settings).
export function guessedZone(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 64) return undefined;
  const zone = tidyZone(value.trim());
  return isTimeZone(zone) ? zone : undefined;
}
