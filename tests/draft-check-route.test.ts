import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/workspaces/[workspaceId]/draft-check/route";
import { waitLine } from "@/components/ledger/ai-wait";
import { createCompany } from "@/lib/companies";
import { prisma } from "@/lib/db";
import { draftEmail } from "@/lib/drafts";
import { answer, calls, fakeGemini } from "./helpers/gemini";
import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));

// The fact check of two new drafts, asked for by the draft panel once they are on screen.

const ORIGIN = "http://localhost:3000";
const OWNER = { userId: "ownerA", workspaceId: "a", role: "owner" } as const;
const SAME = { origin: ORIGIN, "sec-fetch-site": "same-origin" };
const post = (userId: string, workspaceId: string, body: unknown, headers: Record<string, string> = SAME) =>
  asUser(userId, () =>
    POST(new Request(`${ORIGIN}/api/workspaces/${workspaceId}/draft-check`, { method: "POST", headers, body: JSON.stringify(body) }), { params: Promise.resolve({ workspaceId }) }),
  );

async function myDraft() {
  const company = await createCompany(OWNER, { name: "Globex" });
  if (company.status !== "saved") throw new Error("flagged");
  const variants = [{ angle: "A", subject: "Hello", body: "Hi {{firstName}},\n\nGlobex could help.\n\n{{senderName}}\n{{orgName}}" }];
  fakeGemini(answer(JSON.stringify({ variants })), answer(JSON.stringify({ issues: [] })));
  const drafts = await draftEmail(OWNER, company.companyId, { kind: "FIRST_TOUCH", contactId: null, note: null });
  if (!drafts.ok) throw new Error(drafts.error);
  return drafts.data[0].id;
}

beforeEach(async () => {
  await resetAndSeed();
  process.env.GEMINI_API_KEY = "test-gemini-key";
  await prisma.workspace.update({ where: { id: "a" }, data: { aiEnabled: true } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
});
afterAll(() => prisma.$disconnect());

describe("POST draft-check", () => {
  it("checks your own new draft and answers with it, never cached", async () => {
    const id = await myDraft();
    const response = await post("ownerA", "a", { draftIds: [id] });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).checks[id]).toMatchObject({ ai: [], error: null });
  });

  it("gives a teammate nothing for a draft that isn't theirs, and asks no AI", async () => {
    const id = await myDraft();
    const before = calls.length;
    expect(await (await post("officerA", "a", { draftIds: [id] })).json()).toEqual({ checks: {} });
    expect(calls).toHaveLength(before);
  });

  it("refuses another site, another workspace, a bad body and a GET", async () => {
    expect((await post("ownerA", "a", { draftIds: ["x"] }, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post("ownerB", "a", { draftIds: ["x"] })).status).toBe(404);
    expect((await post("ownerA", "a", { draftIds: [] })).status).toBe(400);
    expect((await post("ownerA", "a", { draftIds: ["x", "y", "z"] })).status).toBe(400);
    expect(GET().status).toBe(405);
  });
});

describe("waitLine", () => {
  it("says something new as the wait gets long", () => {
    const steps = [{ from: 0, say: "Writing" }, { from: 21, say: "Trying another" }];
    expect([0, 20, 21, 90].map((s) => waitLine(steps, s))).toEqual(["Writing", "Writing", "Trying another", "Trying another"]);
  });
});
