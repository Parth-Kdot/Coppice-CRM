import { addDays, type Dates } from "@/lib/dates";

// The Monday brief's week: Monday 00:00 to the next Monday 00:00 in the workspace's time zone. Pure date
// arithmetic on calendar dates ("2026-11-23"); the date itself always comes from the database
// clock (dbToday in lib/claims.ts), never from the server's.

// 0 is Sunday and 6 is Saturday, read at noon UTC so no time zone can move the day.
const weekdayOf = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();

// The Monday that starts the week holding this date. A Sunday belongs to the week that began six days before.
export function weekStartOf(ymd: string): string {
  return addDays(ymd, -((weekdayOf(ymd) + 6) % 7));
}

// The Sunday that ends the week starting on this Monday.
export const weekEndOf = (weekStart: string) => addDays(weekStart, 6);

export type WeekRanges = {
  // The week before last, last week, this week and next week each start at one of these moments,
  // and each range runs up to (not including) the next one, so they touch with no gap.
  prevStart: Date;
  lastStart: Date;
  thisStart: Date;
  nextStart: Date;
};

export function weekRanges(weekStart: string, { localMidnight }: Dates): WeekRanges {
  return {
    prevStart: localMidnight(addDays(weekStart, -14)),
    lastStart: localMidnight(addDays(weekStart, -7)),
    thisStart: localMidnight(weekStart),
    nextStart: localMidnight(addDays(weekStart, 7)),
  };
}

// The card is open Monday to Thursday and starts collapsed Friday to Sunday.
export function isOpenByDefault(today: string): boolean {
  const weekday = weekdayOf(today);
  return weekday >= 1 && weekday <= 4;
}

// The cookie that remembers whether the person last left the brief open or closed.
export const BRIEF_COOKIE = "lg-brief";

// Does the card start open? The person's last choice wins. Without one: closed for officers and on
// phones (it would push the claim list a whole screen down); for owners, open Monday to Thursday.
export function briefOpen({ choice, owner, phone, openByDefault }: { choice: string | undefined; owner: boolean; phone: boolean; openByDefault: boolean }): boolean {
  if (choice === "open") return true;
  if (choice === "closed") return false;
  return owner && !phone && openByDefault;
}

// A brand-new workspace has no week to look back on: its brief would read "0 companies were added"
// above the leads just imported, then a row of zeros. So the card waits until the workspace is a
// week old or someone has logged outreach, whichever comes first.
export const BRIEF_AFTER_DAYS = 7;
export function briefWanted({ createdAt, now, hasOutreach }: { createdAt: Date; now: Date; hasOutreach: boolean }): boolean {
  return hasOutreach || now.getTime() - createdAt.getTime() >= BRIEF_AFTER_DAYS * 86_400_000;
}
