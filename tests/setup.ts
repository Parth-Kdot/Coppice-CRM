import "dotenv/config";
import { afterAll, afterEach } from "vitest";
import { installNetworkGuard, scrubTestEnv, takeRefused } from "./helpers/no-network";
import { testDatabaseUrls } from "./test-db";

// .env may hold real AI keys on a laptop. They are cleared on purpose, along with the SDKs' base
// URLs, and every request that would leave this machine is refused (tests/helpers/no-network.ts).
// AI tests set a fake key and queue recorded replies with fakeGemini().
scrubTestEnv(process.env);
installNetworkGuard();

// A refused request fails the test that made it, even when app code turned the error into
// { ok: false }. afterAll catches requests made at import time or in beforeAll and afterAll hooks.
const failIfRefused = () => {
  const refused = takeRefused();
  if (refused.length > 0) throw new Error(`A test tried to use the network: ${[...new Set(refused)].join(", ")}. Tests never leave this machine.`);
};
afterEach(failIfRefused);
afterAll(failIfRefused);

// Runs in each test worker before any test imports lib/db. The app's Prisma client then
// connects to the test database as app_user, so row-level security applies in tests too.
process.env.DATABASE_URL = testDatabaseUrls().appUrl;

// lib/auth.ts refuses to load without these. CI has no real keys, and tests never talk to
// Google, so placeholders are enough. Real values from .env are kept when present.
process.env.BETTER_AUTH_SECRET ??= "test-secret-at-least-32-characters-long";
process.env.GOOGLE_CLIENT_ID ??= "test-google-client-id";
process.env.GOOGLE_CLIENT_SECRET ??= "test-google-client-secret";
// The MCP server's address and token audience come from the site address (lib/mcp/config.ts).
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
