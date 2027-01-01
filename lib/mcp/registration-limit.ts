import { DAY_MS } from "@/lib/dates";
import { dbNow } from "@/lib/claims";
import { prisma, takeSiteSlot } from "@/lib/db";
import { networkOf } from "@/lib/demo/create";

// How many assistants one network may register in a day. Anyone can register one without an account,
// each is a stored row of up to 5 KB, and one nobody allows stays for a week (lib/cleanup.ts), so the
// limit per minute in lib/auth.ts alone would let one machine store 200 MB a day. A whole campus can
// share one address: 200 is far more agents than its clubs connect in a day. Counted in SiteCounter,
// which the daily cron clears.
export const REGISTRATIONS_PER_DAY = 200;

export async function registrationAllowed(headers: Headers | undefined): Promise<boolean> {
  const ip = headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = await dbNow();
  return (await takeSiteSlot(prisma, `register:${networkOf(ip)}`, REGISTRATIONS_PER_DAY, now, new Date(now.getTime() - DAY_MS))).ok;
}
