import "@/preview/env"; // review copies only
import { features } from "@/lib/features";

// Settings shared by the auth config (lib/auth.ts), the MCP route (app/api/mcp) and the pages
// that explain it. Kept apart from lib/auth.ts so pages can import them without loading auth.

// What an assistant can ask for. coppice:read lets it look at the workspaces that allow assistants,
// as you can see them; coppice:write also lets it make changes as you (companies, contacts, claims,
// outreach, follow-ups, stages, imports and, for owners, facts, templates, experiments and the
// handoff). Every change an assistant makes is listed in Settings for the whole workspace, except that
// lines about who is leaving show to owners only. The others are the standard sign-in scopes MCP
// clients ask for (offline_access allows a refresh token, so the assistant doesn't send you back to
// the consent page every hour).
export const READ_SCOPE = "coppice:read";
export const WRITE_SCOPE = "coppice:write";
export const MCP_SCOPES = ["openid", "profile", "email", "offline_access", READ_SCOPE, WRITE_SCOPE] as const;

// What each scope covers, in full: behind "Everything it asks for" on the consent page, and on /agent.
// Research is named only while the app shows it (lib/features.ts). Undefined for a scope with no words.
const scopeLabels = (): Record<string, string> => {
  const shown = features();
  const briefs = shown.SHOW_RESEARCH_BRIEF ? ", research briefs" : "";
  const pages = shown.SHOW_RESEARCH_BRIEF || shown.SHOW_PROSPECT_SCOUT ? " research pages," : "";
  return {
    openid: "Know who you are on Coppice",
    profile: "See your name and picture",
    email: "See your email address",
    offline_access: "Stay connected without asking again (access renews every hour)",
    [READ_SCOPE]:
      `Read what you can see in workspaces that allow agents: companies, contacts, notes, the values a change replaced in the last hour, outreach history, claims, the follow-up queue, members' names (owners also see emails), facts, templates, stats${briefs} and the year-end handoff`,
    [WRITE_SCOPE]:
      `Make changes as you in workspaces that allow agents: add and edit companies and contacts and put back a value changed in the last hour, claim and release, log outreach, set follow-up dates and stages, resolve duplicates and import companies. For owners also facts, templates,${pages} template experiments and the handoff. It cannot delete contacts, facts or uploaded packets. Every change is listed in Settings, and lines about who is leaving show to owners only`,
  };
};
export const scopeLabel = (scope: string): string | undefined => scopeLabels()[scope];

// The same in short, for the consent page's list, so the whole decision fits on a phone. The
// sign-in scopes read as one line, and a scope with no words of its own is shown by its name.
const KNOWS_YOU = ["openid", "profile", "email"];
const SCOPE_SHORT: Record<string, string> = {
  offline_access: "Stay connected without asking again",
  [READ_SCOPE]: "Read your workspaces: companies, contacts, notes, outreach, facts, templates, stats and the handoff",
  [WRITE_SCOPE]: "Make changes as you: companies, contacts, claims, outreach, dates, stages and imports. For owners also facts, templates and the handoff",
};
export function scopeSummary(scopes: readonly string[]): string[] {
  const who = [scopes.includes("profile") && "name and picture", scopes.includes("email") && "email"].filter(Boolean).join(", ");
  const identity = scopes.some((s) => KNOWS_YOU.includes(s)) ? [`Know who you are${who ? ` (${who})` : ""}`] : [];
  // What it can do to your data first, who you are last.
  const readOnly = !scopes.includes(WRITE_SCOPE);
  const rest = [READ_SCOPE, WRITE_SCOPE].filter((s) => scopes.includes(s)).map((s) => (readOnly ? `${SCOPE_SHORT[s]}. It can't change anything.` : SCOPE_SHORT[s]));
  const others = scopes.filter((s) => !KNOWS_YOU.includes(s) && s !== READ_SCOPE && s !== WRITE_SCOPE).map((s) => SCOPE_SHORT[s] ?? s);
  return [...rest, ...identity, ...others];
}

// The site's public address. BETTER_AUTH_URL is already required for Google sign-in; locally it
// falls back to the dev server.
export function appUrl(): string {
  return process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
}

// The MCP server's address, which is also the "resource" every assistant token is bound to.
// A token for any other address is refused.
export function mcpResourceUrl(): string {
  return new URL("/api/mcp", appUrl()).toString();
}
