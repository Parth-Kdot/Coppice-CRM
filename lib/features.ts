// Feature switches the owner can flip without a code change. Each one is read on the server from an
// environment variable, so a client component never reads it directly: a server component reads
// the flag and passes it down as a prop. Turning a flag off only hides the feature's entry points
// (menus, the search, Settings rows, a panel); its pages, actions and saved data stay as they are,
// and a direct link to its page still works.
//
//   COPPICE_SHOW_SCOUT=1            shows Find prospects (Prospect Scout)
//   COPPICE_SHOW_RESEARCH_BRIEF=1   shows the "Who to contact" research brief on company pages
//
// Both are off unless the variable is "1" or "true".

export const FEATURE_ENV = {
  SHOW_PROSPECT_SCOUT: "COPPICE_SHOW_SCOUT",
  SHOW_RESEARCH_BRIEF: "COPPICE_SHOW_RESEARCH_BRIEF",
} as const;

export type FeatureFlag = keyof typeof FEATURE_ENV;
export type Features = Record<FeatureFlag, boolean>;

export function isFeatureOn(flag: FeatureFlag): boolean {
  const value = process.env[FEATURE_ENV[flag]]?.trim().toLowerCase();
  return value === "1" || value === "true";
}

// Read at request time, so a changed variable applies on the next deploy or restart.
export function features(): Features {
  return {
    SHOW_PROSPECT_SCOUT: isFeatureOn("SHOW_PROSPECT_SCOUT"),
    SHOW_RESEARCH_BRIEF: isFeatureOn("SHOW_RESEARCH_BRIEF"),
  };
}
