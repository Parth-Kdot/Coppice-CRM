import { isLocalDatabaseUrl } from "../../prisma/seed-guard";
import type { Provider } from "./types";

// The checks the runner makes before it touches a database or a model. Pure: each takes the
// environment and returns the reason it refuses, or null. The runner exits with code 2 on any of
// them, before anything else loads.

type Env = Record<string, string | undefined>;

export const EVAL_DATABASE = "coppice_eval";

// Evals spend the shared free quota, so they never run in CI or under Vitest.
export function refuseAutomation(env: Env): string | null {
  if (env.GITHUB_ACTIONS) return "Refusing to run evals under GitHub Actions: they make live model calls and are run by hand only.";
  if (env.VITEST) return "Refusing to run evals under Vitest: npm test never makes live model calls.";
  return null;
}

// Both connection strings must point at this machine. The message never includes the URL (it can
// hold a password).
export function refuseDatabase(env: Env): string | null {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    if (!isLocalDatabaseUrl(env[name])) {
      return `Refusing to run evals: ${name} is missing or does not point at localhost, 127.0.0.1 or ::1. Evals only use a local database.`;
    }
  }
  return null;
}

// The eval database's URLs: the same users and server as .env, database coppice_eval. Always
// that database, never the dev one (boilerpitch) or the tests' (boilerpitch_test), so an eval run
// never changes their rows. Call refuseDatabase first.
export function evalDatabaseUrls(env: Env): { appUrl: string; ownerUrl: string } {
  const to = (name: "DATABASE_URL" | "DIRECT_URL") => {
    const base = env[name];
    if (!isLocalDatabaseUrl(base)) throw new Error(`${name} is not a local database URL.`);
    const url = new URL(base as string);
    url.pathname = `/${EVAL_DATABASE}`;
    return url.toString();
  };
  return { appUrl: to("DATABASE_URL"), ownerUrl: to("DIRECT_URL") };
}

const KEY: Record<Provider, string> = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY" };

// A suite needs a key for each provider it calls. In the cloud environment the proxy adds the real
// key, and the variable holds the placeholder "proxy-injected", which counts as set.
export function refuseMissingKeys(providers: Provider[], env: Env): string | null {
  const missing = providers.filter((p) => !env[KEY[p]]?.trim()).map((p) => KEY[p]);
  return missing.length ? `Refusing to run: ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not set.` : null;
}
