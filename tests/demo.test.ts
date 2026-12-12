import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aiGate } from "@/lib/ai/run";
import { checkMembership, AuthzError } from "@/lib/authz";
import { dbNow } from "@/lib/claims";
import { prisma, withTenant } from "@/lib/db";
import { previewImport as previewAction } from "@/app/(app)/[workspaceId]/import/actions";
import { suggestColumns } from "@/app/(app)/[workspaceId]/import/smart-actions";
import { inviteMember, renameWorkspace, updateAiSettings, updateMcpSettings } from "@/app/(app)/[workspaceId]/settings/actions";
import { POST as tryDemo } from "@/app/try/route";
import { uploadFactSheet } from "@/lib/facts";
import {
  createDemoWorkspace,
  DEMO_EMAIL_DOMAIN,
  DEMO_MAX_PER_IP_HOUR,
  DEMO_REFUSAL,
  DEMO_SLUG_PREFIX,
  DEMO_TTL_MS,
  isDemoWorkspace,
  sweepDemoWorkspaces,
} from "@/lib/demo/create";
import { DEMO_AI_MESSAGE } from "@/lib/demo/scripted-ai";
import { DEMO_SPONSORS } from "@/lib/demo/sponsors";
import { draftEmail } from "@/lib/drafts";
import { calls, fakeGemini } from "./helpers/gemini";
import { asUser, signedOut } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

async function clearDemos() {
  await prisma.workspace.deleteMany({ where: { slug: { startsWith: DEMO_SLUG_PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } });
  await prisma.rateLimit.deleteMany({ where: { key: { startsWith: "try:" } } });
}

beforeEach(async () => {
  await resetAndSeed();
  await clearDemos();
});
afterAll(clearDemos);

describe("try-it demo workspace", () => {
  it("gives each visitor a private copy of the made-up sponsors", async () => {
    const one = await createDemoWorkspace();
    const two = await createDemoWorkspace();
    expect(one && two).toBeTruthy();
    if (!one || !two) return;
    expect(one.workspaceId).not.toBe(two.workspaceId);
    expect(await isDemoWorkspace(one.workspaceId)).toBe(true);
    expect(await isDemoWorkspace("a")).toBe(false);

    const companies = await withTenant(one, (tx) => tx.company.findMany({ where: { workspaceId: one.workspaceId }, select: { name: true, website: true } }));
    expect(companies).toHaveLength(DEMO_SPONSORS.length);
    expect(companies.every((c) => c.website?.endsWith(".example.com"))).toBe(true);

    // A visitor is not a member of another visitor's copy, or of a real workspace.
    await expect(checkMembership(one.userId, two.workspaceId)).rejects.toBeInstanceOf(AuthzError);
    await expect(checkMembership(one.userId, "a")).rejects.toBeInstanceOf(AuthzError);
    const seen = await withTenant({ userId: one.userId, workspaceId: two.workspaceId }, (tx) => tx.company.count({ where: { workspaceId: two.workspaceId } }));
    expect(seen).toBe(0);
  });

  it("answers drafts from the script and never calls a model", async () => {
    fakeGemini();
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const company = await withTenant(copy, (tx) =>
      tx.company.findFirstOrThrow({ where: { workspaceId: copy.workspaceId, name: "Voltline Motors" }, select: { id: true, contacts: { select: { id: true } } } }),
    );
    const result = await draftEmail(copy, company.id, { kind: "FIRST_TOUCH", contactId: company.contacts[0].id, note: null });
    expect(calls).toHaveLength(0);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.length).toBeGreaterThan(0);
  });

  it("refuses AI features that have no script, before they fetch anything", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    expect(await aiGate(copy, "RESEARCH_READ")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
    expect(await aiGate(copy, "SCOUT_READ")).toEqual({ ok: false, error: DEMO_AI_MESSAGE });
  });

  it("deletes expired copies and their users, and nothing else", async () => {
    const copy = await createDemoWorkspace();
    const second = await createDemoWorkspace();
    if (!copy || !second) throw new Error("no copy");
    // Still alive a minute before the end, and no longer counted as started in the last minute.
    const almost = await sweepDemoWorkspaces(new Date((await dbNow()).getTime() + DEMO_TTL_MS - 60_000));
    expect(almost).toEqual({ live: 2, lastMinute: 0 });
    const later = new Date((await dbNow()).getTime() + DEMO_TTL_MS + 1000);
    const left = await sweepDemoWorkspaces(later);
    expect(left.live).toBe(0);
    expect(await prisma.workspace.findUnique({ where: { id: copy.workspaceId } })).toBeNull();
    expect(await prisma.workspace.findUnique({ where: { id: second.workspaceId } })).toBeNull();
    expect(await prisma.user.count({ where: { email: { endsWith: DEMO_EMAIL_DOMAIN } } })).toBe(0);
    expect(await prisma.workspace.findUnique({ where: { id: "a" } })).not.toBeNull();
  });
});

describe("POST /try", () => {
  const BASE = "http://localhost:3000";
  // A random address per test, so the per-address count starts at zero.
  const octet = () => Math.floor(Math.random() * 254) + 1;
  const ip = () => `10.${octet()}.${octet()}.${octet()}`;
  const press = (from: string, headers: Record<string, string> = {}) =>
    tryDemo(new Request(`${BASE}/try`, { method: "POST", headers: { origin: BASE, "sec-fetch-site": "same-origin", "x-forwarded-for": `${from}, 10.0.0.1`, ...headers } }));
  const where = (response: Response) => new URL(response.headers.get("location") ?? "", BASE);
  const copies = () => prisma.workspace.count({ where: { slug: { startsWith: DEMO_SLUG_PREFIX } } });

  it("makes a copy and signs the visitor in for as long as the copy lasts", async () => {
    const response = await signedOut(() => press(ip()));
    expect(response.status).toBe(303);
    expect(where(response).pathname).toMatch(/^\/demo-/);
    expect(response.headers.get("set-cookie")).toContain(`Max-Age=${DEMO_TTL_MS / 1000}`);
    expect(DEMO_TTL_MS).toBe(45 * 60 * 1000);
  });

  it("refuses a press from another site and makes nothing", async () => {
    const cross = await signedOut(() => press(ip(), { origin: "https://evil.example", "sec-fetch-site": "cross-site" }));
    expect(cross.status).toBe(303);
    expect(where(cross).pathname).toBe("/");
    const noOrigin = await signedOut(() => tryDemo(new Request(`${BASE}/try`, { method: "POST" })));
    expect(where(noOrigin).pathname).toBe("/");
    expect(await copies()).toBe(0);
  });

  it(`makes at most ${DEMO_MAX_PER_IP_HOUR} copies an hour for one address`, async () => {
    const visitor = ip();
    const answers = [];
    for (let i = 0; i < DEMO_MAX_PER_IP_HOUR + 1; i++) answers.push(where(await signedOut(() => press(visitor))));
    expect(answers.slice(0, DEMO_MAX_PER_IP_HOUR).every((url) => url.pathname.startsWith("/demo-"))).toBe(true);
    expect(answers[DEMO_MAX_PER_IP_HOUR].pathname + answers[DEMO_MAX_PER_IP_HOUR].search).toBe("/?demo=busy");
    expect(await copies()).toBe(DEMO_MAX_PER_IP_HOUR);
    // Another address still gets one.
    expect(where(await signedOut(() => press(ip()))).pathname).toMatch(/^\/demo-/);
  });

  it("sends a demo visitor back to the copy they already have", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const response = await asUser(copy.userId, () => press(ip()));
    expect(where(response).pathname).toBe(`/${copy.workspaceId}`);
    expect(await copies()).toBe(1);
  });

  it("sends someone signed in with a real account to their workspaces", async () => {
    const response = await asUser("ownerA", () => press(ip()));
    expect(where(response).pathname).toBe("/workspaces");
    expect(await copies()).toBe(0);
  });
});

describe("what a demo copy keeps switched off", () => {
  const form = (fields: Record<string, string | File>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };
  const csvFile = () => new File(["name\nAcme\n"], "list.csv", { type: "text/csv" });
  const refused = { ok: false, error: DEMO_REFUSAL };

  it("refuses imports, invites and workspace settings, and changes nothing", async () => {
    const copy = await createDemoWorkspace();
    if (!copy) throw new Error("no copy");
    const workspaceId = copy.workspaceId;
    const as = <T>(run: () => Promise<T>) => asUser(copy.userId, run);

    expect(await as(() => previewAction(null, form({ workspaceId, file: csvFile() })))).toEqual(refused);
    expect(await as(() => suggestColumns(null, form({ workspaceId, file: csvFile() })))).toEqual(refused);
    expect(await as(() => inviteMember(null, form({ workspaceId, email: "friend@example.com", role: "member" })))).toEqual(refused);
    expect(await as(() => renameWorkspace(null, form({ workspaceId, name: "Mine now" })))).toEqual(refused);
    expect(await as(() => updateAiSettings(null, form({ workspaceId, enabled: "true", limit: "1000" })))).toEqual(refused);
    expect(await as(() => updateMcpSettings(null, form({ workspaceId, enabled: "true" })))).toEqual(refused);
    expect(await uploadFactSheet({ ...copy, role: "owner" }, "packet.pdf", new Uint8Array([1, 2, 3]))).toEqual(refused);

    const after = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true, mcpEnabled: true, aiMonthlyLimit: true } });
    expect(after).toEqual({ name: "Electrathon Racing", mcpEnabled: false, aiMonthlyLimit: 300 });
    expect(await prisma.invitation.count({ where: { workspaceId } })).toBe(0);
  });
});
