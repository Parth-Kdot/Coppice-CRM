// An owner's setup after the first companies are in: the queue keeps a short checklist above it until
// both steps are done or the owner hides it (components/ledger/setup-strip.tsx). Plain data, so the
// page and the browser share it.

// Hidden for these workspaces, by id, remembered per browser like the Monday brief's open state.
export const SETUP_COOKIE = "lg-setup-off";
const REMEMBERED = 20;
const idsIn = (cookie: string | undefined) => (cookie ?? "").split(".").filter(Boolean);
export const setupHidden = (cookie: string | undefined, workspaceId: string) => idsIn(cookie).includes(workspaceId);
export const withSetupHidden = (cookie: string | undefined, workspaceId: string) => [...new Set([workspaceId, ...idsIn(cookie)])].slice(0, REMEMBERED).join(".");

// Fewer of the club's own companies than this reads as "still adding them". Samples don't count.
export const SETUP_COMPANIES = 5;

export type SetupStep = { key: "companies" | "invite"; title: string; done: boolean };
export function setupSteps({ companies, invited }: { companies: number; invited: boolean }): SetupStep[] {
  return [
    {
      key: "companies",
      title: companies === 0 ? "Add your own companies" : companies < SETUP_COMPANIES ? `Add the rest of your companies (${companies} so far)` : "Add your companies",
      done: companies >= SETUP_COMPANIES,
    },
    { key: "invite", title: "Invite your officers", done: invited },
  ];
}
