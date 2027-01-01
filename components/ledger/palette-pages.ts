// What the command palette's "Go to" can find: every page, every part of Settings, and a few things
// to do, each with the words people use for it. Data and matching only (palette.tsx draws it).

export type PaletteIcon = "queue" | "board" | "plus" | "sprout" | "import" | "facts" | "stats" | "ask" | "capsule" | "settings" | "person";

// Where it goes: `path` is inside the workspace, `href` is not, and `run` does something instead.
export type PaletteEntry = { key: string; label: string; hint: string; words: string; icon: PaletteIcon } & ({ path: string } | { href: string } | { run: "signOut" });

export type PaletteContext = { isOwner: boolean; askOn: boolean; scoutOn: boolean; demo: boolean };

// With nothing typed, only these three; the rest are found by typing.
const SUGGESTED = ["yours", "board", "new"];

function entries({ isOwner, askOn, scoutOn, demo }: PaletteContext): PaletteEntry[] {
  const only = (shown: boolean, ...list: PaletteEntry[]) => (shown ? list : []);
  return [
    { key: "yours", label: "My follow-ups", hint: "Due companies you claimed", path: "#yours", words: "my mine yours due claimed claims queue reminders tasks", icon: "queue" },
    { key: "board", label: "Board", hint: "Companies by stage", path: "/board", words: "stages companies pipeline kanban sponsors", icon: "board" },
    { key: "new", label: "Add a company", hint: "New company", path: "/companies/new", words: "new create sponsor", icon: "plus" },
    { key: "queue", label: "Queue", hint: "Follow-ups that are due", path: "", words: "home due follow-ups today overdue dashboard", icon: "queue" },
    { key: "fresh", label: "Fresh leads", hint: "Never contacted", path: "#fresh", words: "never contacted new uncontacted unclaimed", icon: "sprout" },
    ...only(askOn && scoutOn, { key: "prospects", label: "Find prospects", hint: "Companies named on Scout pages", path: "/prospects", words: "scout new companies sponsors leads suggestions search", icon: "sprout" }),
    { key: "import", label: "Import", hint: "Bring in a spreadsheet", path: "/import", words: "csv spreadsheet upload sheet excel google paste bulk", icon: "import" },
    { key: "facts", label: "Fact sheet", hint: "What drafts may say", path: "/facts", words: "facts packet pdf ai verify", icon: "facts" },
    { key: "stats", label: "Stats", hint: "Which templates get replies", path: "/stats", words: "statistics analytics report numbers templates reply rate", icon: "stats" },
    ...only(askOn, { key: "ask", label: "Ask Coppice", hint: "Ask about your pipeline", path: "/ask", words: "question copilot assistant ai help how chat", icon: "ask" }),
    { key: "capsule", label: "Time Capsule", hint: "Your year, and the handoff", path: "/capsule", words: "year recap wrapped handoff turnover archive playbook officers", icon: "capsule" },

    { key: "settings", label: "Settings", hint: "Members, templates, AI", path: "/settings", words: "preferences options configure admin", icon: "settings" },
    { key: "members", label: isOwner ? "Members and invites" : "Members", hint: isOwner ? "Add, remove, change roles" : "Who is in this workspace", path: "/settings#members", words: "settings invite add remove people person user team teammate colleague officer owner role permissions promote demote leave", icon: "person" },
    { key: "templates", label: "Templates", hint: "Emails to start from", path: "/settings#templates", words: "settings email message script add edit new", icon: "settings" },
    { key: "agents", label: "Connect your agents", hint: "Claude, ChatGPT, Cursor", path: "/settings#agents", words: "settings mcp claude chatgpt cursor connector integration integrations api address", icon: "settings" },
    { key: "agent-access", label: "Agent access and activity", hint: "Disconnect, see changes", path: "/settings#mcp", words: "settings mcp connected disconnect revoke log history claude chatgpt", icon: "settings" },
    { key: "ai", label: "AI features", hint: "On or off, usage, privacy", path: "/settings#ai", words: "settings artificial intelligence turn usage limit privacy data groq gemini", icon: "settings" },
    { key: "claim-window", label: "Claim window", hint: isOwner ? "How long a claim lasts" : "Set by owners", path: "/settings#claim-window", words: "settings claims days expire expiry hold length duration", icon: "settings" },
    { key: "time-zone", label: "Time zone", hint: isOwner ? "Which day is today" : "Set by owners", path: "/settings#time-zone", words: "settings timezone clock date today city", icon: "settings" },
    ...only(scoutOn && (isOwner || askOn), { key: "sources", label: "Research sources", hint: "Pages AI may read", path: "/settings#research-sources", words: "settings scout websites links urls ai", icon: "settings" }),
    ...only(
      isOwner,
      { key: "export", label: "Export your data", hint: "CSV files", path: "/settings#export", words: "settings csv download backup back excel spreadsheet google sheets companies contacts outreach save copy", icon: "settings" },
      { key: "rename", label: "Rename workspace", hint: "Change the club's name", path: "/settings#workspace", words: "settings name club team title", icon: "settings" },
      { key: "delete-workspace", label: "Delete workspace", hint: "Remove it for everyone", path: "/settings#delete-workspace", words: "settings remove close club danger erase", icon: "settings" },
    ),
    ...only(!demo, { key: "account", label: "Delete my account", hint: "Your sign-in and details", path: "/settings#account", words: "settings remove close your profile erase user", icon: "person" }),

    { key: "tour", label: "Replay the intro tour", hint: "A short walk through", path: "?tour=basics", words: "help tutorial guide onboarding walkthrough how learn start", icon: "person" },
    // A demo visitor has the one workspace, and no account to sign out of.
    ...only(
      !demo,
      { key: "workspaces", label: "Switch workspace", hint: "Your workspaces", href: "/workspaces?list=1", words: "workspaces club team another create new", icon: "person" },
      { key: "signout", label: "Sign out", hint: "On this device", run: "signOut", words: "log out logout signout leave", icon: "person" },
    ),
  ];
}

// "follow-ups", "follow ups" and "followups" are one thing, and so is a word with its plural.
const wordsOf = (text: string): string[] => {
  const lower = text.toLowerCase().replace(/[\u2019']/g, "");
  return [...lower.split(/[^\p{L}\p{N}]+/u), ...lower.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))].filter(Boolean);
};
const typed = (query: string): string[] => query.toLowerCase().replace(/[\u2019']/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// Words that say nothing about which page is meant ("change the time zone", "how do I export").
const FILLER = new Set("a an the my our your i me we to of for in on and or is do does can how where what set change update edit manage open show see go view find".split(" "));

const hits = (words: string[], token: string) => words.some((w) => w.startsWith(token) || (token.length > 3 && token === `${w}s`));

// The pages a text finds, best first: every word typed has to start one of the entry's words, and an
// entry whose own name has them all comes before one found by a word that isn't shown.
export function paletteEntries(query: string, context: PaletteContext): { entry: PaletteEntry; named: boolean }[] {
  const all = entries(context);
  const tokens = typed(query);
  if (tokens.length === 0) return SUGGESTED.map((key) => ({ entry: all.find((e) => e.key === key) as PaletteEntry, named: true }));
  const find = (wanted: string[]) =>
    all
      .map((entry) => {
        const label = wordsOf(entry.label);
        const named = wanted.every((t) => hits(label, t));
        return { entry, named, found: named || wanted.every((t) => hits([...label, ...wordsOf(entry.words)], t)) };
      })
      .filter((e) => e.found)
      .sort((a, b) => Number(b.named) - Number(a.named))
      .map(({ entry, named }) => ({ entry, named }));
  const exact = find(tokens);
  if (exact.length > 0) return exact;
  const meant = tokens.filter((t) => !FILLER.has(t));
  return meant.length > 0 && meant.length < tokens.length ? find(meant) : [];
}
