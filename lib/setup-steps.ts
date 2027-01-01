// An owner's setup after the first companies are in: the queue keeps a short checklist above it until
// every step is done or the owner hides it (components/ledger/setup-strip.tsx). Plain data, so the
// page and the browser share it.

// Hidden for these workspaces, by id, remembered per browser like the Monday brief's open state.
export const SETUP_COOKIE = "lg-setup-off";
const REMEMBERED = 20;
const idsIn = (cookie: string | undefined) => (cookie ?? "").split(".").filter(Boolean);
export const setupHidden = (cookie: string | undefined, workspaceId: string) => idsIn(cookie).includes(workspaceId);
export const withSetupHidden = (cookie: string | undefined, workspaceId: string) => [...new Set([workspaceId, ...idsIn(cookie)])].slice(0, REMEMBERED).join(".");

// Fewer of the club's own companies than this reads as "still adding them". Samples don't count.
export const SETUP_COMPANIES = 5;

// `samples` is a step only while made-up companies sit beside the club's own: they go before officers
// arrive, or an officer's first queue is full of practice data.
export type SetupStep = { key: "companies" | "samples" | "invite"; title: string; done: boolean };
export function setupSteps({ companies, samples = 0, invited, waiting = null }: { companies: number; samples?: number; invited: boolean; waiting?: string | null }): SetupStep[] {
  return [
    {
      key: "companies",
      title: companies === 0 ? "Add your own companies" : companies < SETUP_COMPANIES ? `Add the rest of your companies (${companies} so far)` : "Add your companies",
      done: companies >= SETUP_COMPANIES,
    },
    ...(samples > 0 && companies > 0 ? [{ key: "samples" as const, title: samples === 1 ? "Remove the sample company" : `Remove the ${samples} sample companies`, done: false }] : []),
    { key: "invite", title: waiting ? `${waiting} is invited and has not joined yet` : "Invite your officers", done: invited },
  ];
}

// Once everything is done the strip says so, until it is dismissed. Only in a young workspace: a club that
// set itself up long ago has nothing to be told.
export const SETUP_DONE_DAYS = 30;
