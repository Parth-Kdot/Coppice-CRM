import dns from "node:dns";
import http, { createServer, type Server } from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, test, vi } from "vitest";
import { z } from "zod";
import { generate } from "@/lib/ai/client";
import { createCimdFetch } from "@/lib/mcp/cimd-fetch";
import { fetchResearchPage, nodeTransport, USER_AGENT } from "@/lib/research/fetch";
import { AI_ENV, installNetworkGuard, isLoopbackHost, scrubTestEnv, takeRefused } from "./helpers/no-network";

// The guard in tests/setup.ts: AI keys cleared, and nothing leaves this machine. Every test here
// that sets off a refusal drains takeRefused() itself, so tests/setup.ts doesn't fail it.

// Read before any hook runs: tests/setup.ts has already cleared these.
const envAtLoad = AI_ENV.filter((name) => process.env[name] !== undefined);

const REFUSED = /^Tests never use the network\. Refused /;

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
});

describe("the AI environment", () => {
  it("is already clear when a test file loads", () => {
    expect(envAtLoad).toEqual([]);
  });

  it("scrubTestEnv removes every AI key and base URL and keeps everything else", () => {
    const env: Record<string, string | undefined> = Object.fromEntries(AI_ENV.map((name) => [name, "x"]));
    env.DATABASE_URL = "postgresql://localhost/db";
    env.BETTER_AUTH_SECRET = "secret";
    scrubTestEnv(env);
    expect(env).toEqual({ DATABASE_URL: "postgresql://localhost/db", BETTER_AUTH_SECRET: "secret" });
    for (const name of ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GROQ_API_KEY", "GOOGLE_GEMINI_BASE_URL", "GROQ_BASE_URL", "GOOGLE_GENAI_USE_VERTEXAI"]) {
      expect(AI_ENV).toContain(name);
    }
  });
});

describe("isLoopbackHost", () => {
  test.for([
    ["localhost", true],
    ["127.0.0.1", true],
    ["::1", true],
    ["[::1]", true],
    ["generativelanguage.googleapis.com", false],
    ["api.groq.com", false],
    ["example.com", false],
    ["10.0.0.1", false],
    ["localhost.evil.com", false],
    ["research.invalid", false],
  ] as const)("%s is %s", ([host, expected]) => {
    expect(isLoopbackHost(host)).toBe(expected);
  });
});

describe("fetch", () => {
  test.for([
    ["https://generativelanguage.googleapis.com/v1beta/models", "https://generativelanguage.googleapis.com"],
    ["https://api.groq.com/openai/v1/chat/completions", "https://api.groq.com"],
    ["https://example.com/", "https://example.com"],
  ])("refuses %s, naming only the origin", async ([url, origin]) => {
    const error = await fetch(url).then(
      () => null,
      (e: Error) => e,
    );
    expect(error?.message).toMatch(REFUSED);
    expect(error?.message).toContain(`Refused ${origin}.`);
    expect(error?.message).not.toContain(url);
    expect(takeRefused()).toEqual([origin]);
    expect(takeRefused()).toEqual([]);
  });

  it("is the guard again after vi.stubGlobal and vi.unstubAllGlobals", async () => {
    vi.stubGlobal("fetch", async () => new Response("stub"));
    expect(await (await fetch("https://example.com/")).text()).toBe("stub");
    vi.unstubAllGlobals();
    await expect(fetch("https://example.com/")).rejects.toThrow(REFUSED);
    expect(takeRefused()).toEqual(["https://example.com"]);
  });

  it("is not wrapped again when the guard is installed twice", async () => {
    const before = globalThis.fetch;
    const request = http.request;
    installNetworkGuard();
    expect(globalThis.fetch).toBe(before);
    expect(http.request).toBe(request);
    await expect(fetch("https://example.com/")).rejects.toThrow(REFUSED);
    expect(takeRefused()).toEqual(["https://example.com"]);
  });
});

describe("DNS", () => {
  it("refuses an outside name and still resolves localhost", async () => {
    await expect(dns.promises.lookup("example.com")).rejects.toThrow(REFUSED);
    expect(takeRefused()).toEqual(["example.com"]);
    const local = await dns.promises.lookup("localhost");
    expect(["127.0.0.1", "::1"]).toContain(local.address);
  });

  it("refuses an outside name through the callback form", async () => {
    const error = await new Promise<Error | null>((resolve) => dns.lookup("example.com", (e) => resolve(e)));
    expect(error?.message).toMatch(REFUSED);
    expect(takeRefused()).toEqual(["example.com"]);
  });
});

describe("node:http and node:https", () => {
  let server: Server;
  let port: number;

  beforeAll(async () => {
    server = createServer((_req, res) => res.end("local"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  test.for([
    ["http.request", () => http.request("http://example.com/")],
    ["http.get", () => http.get("http://example.com/")],
    ["https.request", () => https.request("https://example.com/")],
    ["https.get", () => https.get("https://example.com/")],
    ["http.request with options", () => http.request({ hostname: "example.com", path: "/" })],
  ] as const)("%s to example.com is refused", ([, call]) => {
    expect(call).toThrow(REFUSED);
    expect(takeRefused()).toEqual(["example.com"]);
  });

  it("lets a request to a 127.0.0.1 server through", async () => {
    const body = await new Promise<string>((resolve, reject) => {
      http
        .get(`http://127.0.0.1:${port}/`, (res) => {
          let text = "";
          res.on("data", (chunk) => (text += chunk));
          res.on("end", () => resolve(text));
        })
        .on("error", reject);
    });
    expect(body).toBe("local");
  });

  const transport = (address: string) =>
    nodeTransport({
      url: new URL(`http://research.invalid:${port}/page`),
      address: { address, family: 4 },
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5_000),
      connectTimeoutMs: 2_000,
    });

  it("lets the research fetcher reach a name pinned to 127.0.0.1", async () => {
    const response = await transport("127.0.0.1");
    expect(response.status).toBe(200);
    response.close();
  });

  it("refuses the research fetcher when the name is pinned to a public address", async () => {
    await expect(transport("93.184.216.34")).rejects.toThrow(REFUSED);
    expect(takeRefused()).toEqual(["research.invalid"]);
  });
});

describe("the app's own outbound paths with their default dependencies", () => {
  it("the research fetcher gets no page and only its host is refused", async () => {
    const result = await fetchResearchPage("https://careers.acme.com/jobs", { approvedHosts: ["careers.acme.com"] });
    expect(result.ok).toBe(false);
    expect([...new Set(takeRefused())]).toEqual(["careers.acme.com"]);
  });

  it("the MCP client metadata fetcher rejects and records the host", async () => {
    const cimdFetch = createCimdFetch();
    await expect(cimdFetch("https://assistant.example/client.json", { signal: AbortSignal.timeout(5_000) })).rejects.toThrow();
    expect([...new Set(takeRefused())]).toEqual(["assistant.example"]);
  });

  const Pitch = z.object({ subject: z.string().max(120) });

  it("a Gemini call with a key and no recorded reply fails instead of reaching Google", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const result = await generate({ feature: "DRAFT", system: "You write short emails.", prompt: "Draft one.", schema: Pitch });
    expect(result.ok).toBe(false);
    const refused = takeRefused();
    expect(refused.length).toBeGreaterThan(0);
    expect(new Set(refused)).toEqual(new Set(["https://generativelanguage.googleapis.com"]));
  });

  it("a Groq call with a key and no recorded reply fails instead of reaching Groq", async () => {
    process.env.GROQ_API_KEY = "test-groq-key";
    const result = await generate({ feature: "IMPORT_ROWS", system: "You read rows.", prompt: "Read them.", schema: Pitch });
    expect(result.ok).toBe(false);
    const refused = takeRefused();
    expect(refused.length).toBeGreaterThan(0);
    expect(new Set(refused)).toEqual(new Set(["https://api.groq.com"]));
  });
});
