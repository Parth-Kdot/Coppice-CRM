import { globSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { afterAll, beforeEach, describe, expect, it, test, vi } from "vitest";
import { createWorkspace } from "@/app/(app)/workspaces/actions";
import { inviteMember } from "@/app/(app)/[workspaceId]/settings/actions";
import { prisma, withTenant } from "@/lib/db";
import { form } from "./helpers/form";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// Source-code guards: these read the code itself and fail the build if a dangerous pattern
// appears. They turn the raw SQL allowlist and the claim-writing rule into something CI enforces, not something to remember.
const APP_CODE = ["app/**/*.{ts,tsx}", "lib/**/*.ts", "components/**/*.tsx", "proxy.ts"];
const ALL_CODE = [...APP_CODE, "scripts/**/*.ts"];
const files = (patterns: string[]) => patterns.flatMap((pattern) => globSync(pattern));
const source = (file: string) => readFileSync(file, "utf8");
// The code with comments removed, so a sentence that names a function is not a use of it.
const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const code = (file: string) => stripComments(source(file));

// Raw SQL may only appear in these places (the raw SQL allowlist). Migrations and tests are allowed too
// but aren't scanned here.
const RAW_SQL_ALLOWED = ["lib/claims.ts", "lib/db.ts", "scripts/local-db.ts"];

describe("source guards", () => {
  it("finds the code to scan (so these tests can't pass by checking nothing)", () => {
    expect(files(APP_CODE).length).toBeGreaterThan(10);
  });

  it("only lib/previous-versions.ts touches previous versions, and only the company page and get_company read them", () => {
    // Comments are removed first (code()), so a sentence that names a function is not a use of it.
    expect(files(APP_CODE).filter((f) => /\.previousVersion\b/.test(code(f)))).toEqual(["lib/previous-versions.ts"]);
    // Any way of importing the module (the alias or a relative path, resolved from the file), and any
    // mention of the page reader (a renamed import, a function passed by reference), counts.
    const importsPreviousVersions = (f: string) =>
      [...code(f).matchAll(/from\s+["']([^"']+)["']/g)].some(([, spec]) => {
        const target = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? join(dirname(f), spec) : null;
        return target !== null && normalize(target) === "lib/previous-versions";
      });
    expect(files(APP_CODE).filter(importsPreviousVersions).sort()).toEqual(
      ["app/(app)/[workspaceId]/companies/[companyId]/page.tsx", "lib/companies.ts", "lib/mcp/tools/companies.ts", "lib/restore-version.ts"].sort(),
    );
    expect(files(APP_CODE).filter((f) => /\bgetCompanyPage\b/.test(code(f))).sort()).toEqual(
      ["app/(app)/[workspaceId]/companies/[companyId]/page.tsx", "lib/companies.ts", "lib/mcp/tools/companies.ts"].sort(),
    );
    // get_company also returns previous versions, so nothing outside the MCP server may import its tools.
    expect(files(APP_CODE).filter((f) => !f.startsWith("lib/mcp/") && /from\s+["'][^"']*mcp\/tools(\/[^"']*)?["']/.test(code(f)))).toEqual([]);
  });

  test.for(files(ALL_CODE))("%s never uses the unsafe raw SQL functions", (file) => {
    // These take a plain string, so anything glued into it can become SQL. The tagged-template
    // forms ($queryRaw`...${value}`) send values separately as parameters instead.
    expect(source(file)).not.toMatch(/\$(queryRaw|executeRaw)Unsafe|Prisma\.raw\(/);
  });

  test.for(files(ALL_CODE).filter((file) => !RAW_SQL_ALLOWED.includes(file)))(
    "%s has no raw SQL (only allowlisted files may)",
    (file) => {
      expect(source(file)).not.toMatch(/\$queryRaw|\$executeRaw|Prisma\.sql|\.query\(\s*[`"']/);
    },
  );

  test.for(files(APP_CODE))("%s never imports from scripts/ (local tooling stays out of the app)", (file) => {
    expect(source(file)).not.toMatch(/from\s+["'](\.\.\/)+scripts\/|from\s+["']@\/scripts\//);
  });

  test.for(files(APP_CODE))("%s has no eval, new Function or raw HTML injection", (file) => {
    expect(source(file)).not.toMatch(/\beval\(|new Function\(|dangerouslySetInnerHTML|\.innerHTML\s*=/);
  });

  // Only lib/claims.ts may write a claim. Reading is fine (`claimedById: true` in a
  // select, or `claimedBy` to show the holder); assigning anything else is a write.
  test.for(files(APP_CODE).filter((file) => file !== "lib/claims.ts"))("%s never writes a claim field", (file) => {
    // The lookahead skips the spaces itself, so `claimedById: true` (a read) never matches.
    expect(source(file)).not.toMatch(/\b(claimedById|claimExpiresAt)\s*:(?!\s*true\b)|"(claimedById|claimExpiresAt)"\s*=/);
  });
  // Only setFollowUp in lib/claims.ts writes follow-up history, in the same transaction as the move.
  test.for(files(APP_CODE).filter((file) => file !== "lib/claims.ts"))("%s never writes follow-up history", (file) => {
    expect(source(file)).not.toMatch(/followUpChange\.(create|createMany|createManyAndReturn|upsert|update|updateMany|delete|deleteMany)\b|INSERT\s+INTO\s+"FollowUpChange"/i);
  });
});

// ----- No mail-sending libraries -----
// The app never sends email (officers send from their own mail). These fail the build if a
// mail library shows up in package.json, anywhere in the lockfile, or in an import.

// Exact names, never substrings: jsesc and node-releases must not match.
const MAIL_PACKAGES = new Set([
  "nodemailer",
  "resend",
  "postmark",
  "mailgun.js",
  "mailgun-js",
  "@aws-sdk/client-ses",
  "@aws-sdk/client-sesv2",
  "emailjs",
  "node-mailjet",
  "@mailchimp/mailchimp_transactional",
  "mandrill-api",
  "sparkpost",
  "sib-api-v3-sdk",
  "mailersend",
  // These do more than mail, but nothing uses them today. A future feature can lift the ban on purpose.
  "googleapis",
  "@googleapis/gmail",
  "@microsoft/microsoft-graph-client",
]);
const MAIL_SCOPES = ["@sendgrid/", "@emailjs/", "@sendinblue/", "@getbrevo/"];

// Also any name with smtp or nodemailer as a whole part (smtp-server, @types/nodemailer).
const isMailPackage = (name: string) =>
  MAIL_PACKAGES.has(name) || MAIL_SCOPES.some((scope) => name.startsWith(scope)) || name.split(/[-/]/).some((part) => part === "smtp" || part === "nodemailer");

// The package a module specifier names: "@scope/name/sub" is @scope/name, "name/sub" is name.
const packageOf = (spec: string) => spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
const importedPackages = (text: string) =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["']([^"']+)["']/g)].map(([, spec]) => packageOf(spec));
const MAIL_API = /\bsendMail\b|users\.messages\.send|createTransport\(|api\.sendgrid\.com|api\.resend\.com|api\.postmarkapp\.com|api\.mailgun\.net|gmail\.googleapis\.com/;

const manifest = JSON.parse(source("package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
const manifestNames = [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})];
const lockNames = Object.keys((JSON.parse(source("package-lock.json")) as { packages: Record<string, unknown> }).packages)
  .filter((key) => key.includes("node_modules/"))
  .map((key) => key.slice(key.lastIndexOf("node_modules/") + "node_modules/".length));

describe("no mail-sending libraries", () => {
  it("reads package.json and the lockfile (so these tests can't pass by checking nothing)", () => {
    expect(manifestNames.length).toBeGreaterThan(10);
    expect(new Set(lockNames).size).toBeGreaterThan(100);
  });

  it("package.json and package-lock.json hold no mail library", () => {
    expect(manifestNames.filter(isMailPackage)).toEqual([]);
    expect([...new Set(lockNames.filter(isMailPackage))]).toEqual([]);
  });

  test.for(files(ALL_CODE))("%s imports no mail library and calls no mail API", (file) => {
    const text = code(file);
    expect(importedPackages(text).filter(isMailPackage)).toEqual([]);
    expect(text).not.toMatch(MAIL_API);
  });

  test.for([
    ["nodemailer", true],
    ["resend", true],
    ["@sendgrid/mail", true],
    ["postmark", true],
    ["mailgun.js", true],
    ["@aws-sdk/client-sesv2", true],
    ["@emailjs/nodejs", true],
    ["smtp-server", true],
    ["googleapis", true],
    ["jsesc", false],
    ["node-releases", false],
    ["graphmatch", false],
    ["resend-like-name", false],
    ["resend-webhooks", false],
    ["@prisma/client", false],
  ] as const)("the mail matcher says %s is %s", ([name, expected]) => {
    expect(isMailPackage(name)).toBe(expected);
  });

  it("finds every way of importing a package", () => {
    const sample = `import a from "nodemailer";\nconst b = await import("resend");\nconst c = require('@sendgrid/mail/sub');\nimport "postmark";`;
    expect(importedPackages(sample)).toEqual(["nodemailer", "resend", "@sendgrid/mail", "postmark"]);
  });
});

// ----- No Node clock beside the database clock -----
// Claim expiry and any "today" come from the database clock (dbNow, dbToday in lib/claims.ts),
// never Node's. A Node clock (new Date(), Date.now) in a file that already uses the database
// clock, or that feeds a `now` into claim liveness, is almost always a mistake.

const NODE_CLOCK = /\bnew Date\s*\(\s*\)|\bnew Date\b(?!\s*\()|\bDate\.now\b/;
// Functions that take a `now` and pass it on into claim liveness. Callers give them dbNow().
const CLOCK_FED = ["claimState", "claimView", "heldBy", "notHeldByOthers", "tourCompany", "legalMoves", "nextBestMove", "filterClauses", "toRow"];
const USES_DB_CLOCK = new RegExp(`\\b(dbNow|dbToday|${CLOCK_FED.join("|")})\\b`);
// A clock-fed function called with a Node clock as an argument. new Date(`...`) parses text, so it
// is not a clock read.
const CLOCK_FED_CALL = new RegExp(`\\b(${CLOCK_FED.join("|")})\\([^;{}]*?(\\bnew Date\\b(?!\\s*\\(\\s*[^)\\s])|\\bDate\\.now\\b)`);

// Record stamps on Node's clock in files that also use the database clock. Each snippet is
// removed exactly as many times as it is listed, so one more copy still fails.
const NODE_CLOCK_STAMPS: Record<string, { snippets: string[]; reason: string }> = {
  "lib/companies.ts": {
    snippets: ["archivedAt: new Date()"],
    reason: "When a company was archived. A record stamp, never compared with a claim expiry or today.",
  },
  "lib/onboarding.ts": {
    snippets: ["const now = new Date();", "const now = new Date();", "hidden ? new Date() : null"],
    reason: "When onboarding steps were done, dismissed or hidden. Record stamps, never compared with a claim expiry or today.",
  },
  "lib/research/brief.ts": {
    snippets: ["fetchedAt: new Date()"],
    reason: "When a research page was fetched. A record stamp shown to people, not a claim or deadline check.",
  },
};

const occurrences = (text: string, snippet: string) => text.split(snippet).length - 1;
const withoutStamps = (file: string, text: string) =>
  (NODE_CLOCK_STAMPS[file]?.snippets ?? []).reduce((rest, snippet) => rest.replace(snippet, ""), text);
const dbClockFiles = () => files(APP_CODE).filter((file) => USES_DB_CLOCK.test(code(file)));

describe("no Node clock in claim logic", () => {
  it("finds the files that use the database clock (so these tests can't pass by checking nothing)", () => {
    expect(dbClockFiles().length).toBeGreaterThan(10);
    expect(dbClockFiles()).toContain("lib/claims.ts");
  });

  it("lib/claims.ts never reads Node's clock", () => {
    expect(code("lib/claims.ts")).not.toMatch(NODE_CLOCK);
    // Parsing a date from text is fine.
    expect(code("lib/claims.ts")).toContain("new Date(`${text}T00:00:00Z`)");
  });

  test.for(dbClockFiles())("%s reads no Node clock beside the database clock (outside its listed stamps)", (file) => {
    expect(withoutStamps(file, code(file))).not.toMatch(NODE_CLOCK);
  });

  it("every listed stamp is still there, the listed number of times, in a scanned file", () => {
    expect(Object.keys(NODE_CLOCK_STAMPS)).not.toContain("lib/claims.ts");
    const scanned = dbClockFiles();
    for (const [file, { snippets, reason }] of Object.entries(NODE_CLOCK_STAMPS)) {
      expect(scanned, file).toContain(file);
      expect(reason.length, file).toBeGreaterThan(20);
      for (const snippet of new Set(snippets)) {
        expect(occurrences(code(file), snippet), `${file}: ${snippet}`).toBe(snippets.filter((s) => s === snippet).length);
      }
    }
  });

  test.for(files(APP_CODE))("%s never passes a Node clock to a clock-fed function", (file) => {
    expect(code(file)).not.toMatch(CLOCK_FED_CALL);
  });

  test.for([
    ["heldBy(id, new Date())", true],
    ["claimState(c, Date.now(), u)", true],
    ["tourCompany(m, new Date)", true],
    ["const now = new Date()", true],
    ["const now = new Date;", true],
    ["const clock = Date.now;", true],
    ["heldBy(id, now)", false],
    ["new Date(`${ymd}T00:00:00Z`)", false],
    ["new Date(now - DAY_MS)", false],
    ["// new Date()", false],
  ] as const)("the clock matcher says %s is %s", ([sample, expected]) => {
    expect(NODE_CLOCK.test(stripComments(sample))).toBe(expected);
  });

  test.for([
    ["heldBy(id, new Date())", true],
    ["claimState(c, Date.now(), u)", true],
    ["tourCompany(m, new Date)", true],
    ["heldBy(id, now)", false],
    ["toRow(row, new Date(`${ymd}T00:00:00Z`))", false],
    ["legalMoves(state, await dbNow())", false],
  ] as const)("the clock-fed call matcher says %s is %s", ([sample, expected]) => {
    expect(CLOCK_FED_CALL.test(sample)).toBe(expected);
  });

  it("counts listed stamps, so one more copy still fails", () => {
    const extra = `${code("lib/onboarding.ts")}\nconst now = new Date();`;
    expect(withoutStamps("lib/onboarding.ts", extra)).toMatch(NODE_CLOCK);
  });
});

// The same attack strings against the real code. Every value travels as a parameter, so
// Postgres treats it as plain text, never as SQL.
const INJECTIONS = [
  "a'; DROP TABLE \"Company\"; --",
  "' OR '1'='1",
  "a' UNION SELECT email FROM \"user\" --",
  "\\'; DELETE FROM membership; --",
];

describe("SQL injection attempts", () => {
  beforeEach(async () => {
    await resetAndSeed();
    process.env.WORKSPACE_CREATOR_EMAILS = "ownera@example.com";
  });

  afterAll(async () => {
    delete process.env.WORKSPACE_CREATOR_EMAILS;
    await prisma.$disconnect();
  });

  // Nothing deleted or dropped. Creating a workspace adds its creator's membership, hence the parameter.
  const tablesIntact = async ({ memberships = 3 } = {}) => {
    expect(await prisma.user.count()).toBe(3);
    expect(await prisma.membership.count()).toBe(memberships);
    const [{ exists }] = await prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT to_regclass('public."Company"') IS NOT NULL AS exists`;
    expect(exists).toBe(true);
  };

  test.for(INJECTIONS)("withTenant treats %j as an id that matches nothing", async (attack) => {
    const seen = await withTenant({ userId: attack, workspaceId: attack }, (tx) => tx.company.findMany());
    expect(seen).toEqual([]);
    await tablesIntact();
  });

  test.for(INJECTIONS)("a workspace named %j is stored as plain text", async (attack) => {
    await asUser("ownerA", () => createWorkspace(null, form({ name: attack.slice(0, 80) }))).catch(() => {});
    expect(await prisma.workspace.count({ where: { name: attack.slice(0, 80).trim() } })).toBe(1);
    await tablesIntact({ memberships: 4 });
  });

  test.for(INJECTIONS)("an id of %j in a server action is refused, nothing else happens", async (attack) => {
    const result = await asUser("ownerA", () =>
      inviteMember(null, form({ workspaceId: attack, email: "x@example.com", role: "member" })),
    );
    expect(result.ok).toBe(false);
    await tablesIntact();
  });
});
