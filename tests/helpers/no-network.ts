import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

// Tests never use the network. tests/setup.ts calls scrubTestEnv() and installNetworkGuard() in
// every test worker, so a test that forgets its recorded reply fails here instead of reaching
// Gemini, Groq or any other outside host (and using up a real key's free quota).
//
// Only this machine is allowed: the test database, and the 127.0.0.1 servers some tests start.
// Every other request through fetch, node:http, node:https or DNS is refused and recorded, and
// tests/setup.ts fails the test (or file) that made it, even if app code caught the error.
// Raw sockets (node:net, node:tls) are left alone, since Postgres connects through them.

// Every variable the AI SDKs read for a key, a base URL or a backend switch. Found by reading
// lib/ai/client.ts and grepping node_modules/@google/genai and node_modules/groq-sdk.
export const AI_ENV = [
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GROQ_API_KEY",
  "GOOGLE_GEMINI_BASE_URL",
  "GROQ_BASE_URL",
  "GOOGLE_GENAI_USE_VERTEXAI",
  "GOOGLE_GENAI_USE_ENTERPRISE",
  "GOOGLE_GENAI_API_KEY",
  "GOOGLE_GENAI_ACCESS_TOKEN",
  "GOOGLE_VERTEX_BASE_URL",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLOUD_LOCATION",
  "GROQ_CUSTOM_HEADERS",
] as const;

export function scrubTestEnv(env: Record<string, string | undefined>) {
  for (const name of AI_ENV) delete env[name];
}

const LOOPBACK_NAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// A hostname as a test writes it. Only these exact names count; localhost.evil.com does not.
export const isLoopbackHost = (host: string) => LOOPBACK_NAMES.has(host.toLowerCase());

// An address a connection actually goes to: anything in 127.0.0.0/8, or ::1.
export const isLoopbackAddress = (ip: string) => {
  const bare = ip.replace(/^\[|\]$/g, "").toLowerCase();
  return bare === "::1" || (isIP(bare) === 4 && bare.startsWith("127."));
};

const message = (target: string) =>
  `Tests never use the network. Refused ${target}. Queue a recorded reply with fakeGemini() from tests/helpers/gemini.ts (Groq replies too, see tests/helpers/groq.ts).`;

type LookupCallback = (error: NodeJS.ErrnoException | null, address?: unknown, family?: number) => void;
type AnyFn = (...args: never[]) => unknown;

type GuardState = {
  refused: string[];
  original: {
    fetch: typeof fetch;
    httpRequest: typeof http.request;
    httpGet: typeof http.get;
    httpsRequest: typeof https.request;
    httpsGet: typeof https.get;
    lookup: typeof dns.lookup;
    promisesLookup: typeof dns.promises.lookup;
  };
  guards: {
    fetch: typeof fetch;
    httpRequest: typeof http.request;
    httpGet: typeof http.get;
    httpsRequest: typeof https.request;
    httpsGet: typeof https.get;
    lookup: typeof dns.lookup;
    promisesLookup: typeof dns.promises.lookup;
  };
};

// Kept on globalThis under a registered symbol, so a worker that runs several test files (or a
// module loaded twice) shares one guard instead of wrapping it again.
const KEY = Symbol.for("coppice.noNetwork");
type GlobalWithGuard = typeof globalThis & { [KEY]?: GuardState };
const state = () => (globalThis as GlobalWithGuard)[KEY];

function refuse(target: string): Error {
  state()?.refused.push(target);
  return Object.assign(new Error(message(target)), { code: "ENOTFOUND", hostname: target });
}

// Returns the refused hosts and origins since the last call, and clears the list.
export function takeRefused(): string[] {
  const s = state();
  if (!s) return [];
  return s.refused.splice(0, s.refused.length);
}

const urlOf = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

// node:http and node:https take (url, options?, callback?) or (options, callback?).
type RequestArgs = unknown[];
type Options = { hostname?: string | null; host?: string | null; lookup?: unknown } & Record<string, unknown>;

function hostOf(args: RequestArgs): { host: string; options: Options | null; index: number } {
  const [first, second] = args;
  if (typeof first === "string" || first instanceof URL) {
    const url = new URL(first);
    const options = second && typeof second === "object" ? (second as Options) : null;
    const host = options?.hostname ?? options?.host ?? url.hostname;
    return { host: String(host), options, index: options ? 1 : -1 };
  }
  const options = (first ?? {}) as Options;
  return { host: String(options.hostname ?? options.host ?? "localhost"), options, index: 0 };
}

// A request with its own lookup (the research fetcher pins the address it checked) is judged by
// the address it connects to, not the name. Every address the lookup hands back must be loopback.
function guardedLookup(host: string, lookup: (...args: unknown[]) => void) {
  return (hostname: string, options: unknown, callback: LookupCallback) => {
    lookup(hostname, options, (error: NodeJS.ErrnoException | null, address?: unknown, family?: number) => {
      if (error) return callback(error);
      const list = Array.isArray(address) ? (address as { address: string }[]).map((a) => a.address) : [String(address)];
      if (list.length === 0 || !list.every(isLoopbackAddress)) return callback(refuse(host));
      callback(null, address, family);
    });
  };
}

function guardRequest<F extends typeof http.request | typeof http.get>(original: F): F {
  return function guarded(this: unknown, ...args: RequestArgs) {
    const { host, options, index } = hostOf(args);
    const bare = host.replace(/^\[|\]$/g, "");
    if (options && typeof options.lookup === "function") {
      if (isIP(bare) && !isLoopbackAddress(bare)) throw refuse(host);
      const next = [...args];
      next[index] = { ...options, lookup: guardedLookup(host, options.lookup as (...a: unknown[]) => void) };
      return (original as AnyFn).apply(this, next as never[]);
    }
    if (!isLoopbackHost(host) && !isLoopbackAddress(bare)) throw refuse(host);
    return (original as AnyFn).apply(this, args as never[]);
  } as unknown as F;
}

export function installNetworkGuard() {
  const g = globalThis as GlobalWithGuard;
  const existing = g[KEY];
  if (existing) {
    // Put the same guards back (never a new wrapper), in case a file left a stub behind.
    apply(existing.guards);
    return;
  }

  const original: GuardState["original"] = {
    fetch: globalThis.fetch,
    httpRequest: http.request,
    httpGet: http.get,
    httpsRequest: https.request,
    httpsGet: https.get,
    lookup: dns.lookup,
    promisesLookup: dns.promises.lookup,
  };

  const guardFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(urlOf(input));
    if (!isLoopbackHost(url.hostname) && !isLoopbackAddress(url.hostname)) throw refuse(url.origin);
    return original.fetch(input, init);
  }) as typeof fetch;

  const guardLookup = function (this: unknown, hostname: string, ...rest: unknown[]) {
    if (isLoopbackHost(hostname) || isLoopbackAddress(hostname)) return (original.lookup as AnyFn).apply(this, [hostname, ...rest] as never[]);
    const callback = rest[rest.length - 1];
    const error = refuse(hostname);
    if (typeof callback === "function") process.nextTick(() => (callback as LookupCallback)(error));
    else throw error;
  } as unknown as typeof dns.lookup;

  const guardPromisesLookup = (async (hostname: string, ...rest: unknown[]) => {
    if (isLoopbackHost(hostname) || isLoopbackAddress(hostname)) return (original.promisesLookup as AnyFn)(...([hostname, ...rest] as never[]));
    throw refuse(hostname);
  }) as unknown as typeof dns.promises.lookup;

  const guards: GuardState["guards"] = {
    fetch: guardFetch,
    httpRequest: guardRequest(original.httpRequest),
    httpGet: guardRequest(original.httpGet),
    httpsRequest: guardRequest(original.httpsRequest),
    httpsGet: guardRequest(original.httpsGet),
    lookup: guardLookup,
    promisesLookup: guardPromisesLookup,
  };

  g[KEY] = { refused: [], original, guards };
  apply(guards);
}

function apply(guards: GuardState["guards"]) {
  // A plain assignment, never vi.stubGlobal: vi.unstubAllGlobals() in other files then puts the
  // guard back, not the real fetch.
  globalThis.fetch = guards.fetch;
  http.request = guards.httpRequest;
  http.get = guards.httpGet;
  https.request = guards.httpsRequest;
  https.get = guards.httpsGet;
  dns.lookup = guards.lookup;
  dns.promises.lookup = guards.promisesLookup;
}
