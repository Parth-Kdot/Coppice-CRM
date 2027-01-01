import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runImport } from "@/app/(app)/[workspaceId]/import/actions";
import { createCompany } from "@/lib/companies";
import { previewImport } from "@/lib/csv";
import { prisma } from "@/lib/db";
import { SAMPLE_CSV } from "@/lib/import-sample";
import { liveSampleCompanies, onlySamples } from "@/lib/import-sample-server";
import { hasInvited, setupLeft } from "@/lib/setup";
import { SETUP_COMPANIES, setupHidden, setupSteps, withSetupHidden } from "@/lib/setup-steps";

import { asUser } from "./helpers/next-request";
import { resetAndSeed } from "./helpers/seed";

vi.mock("next/headers", () => import("./helpers/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

describe("the setup checklist's steps", () => {
  it("counts only steps that are done", () => {
    expect(setupSteps({ companies: 0, invited: false }).map((s) => s.done)).toEqual([false, false]);
    expect(setupSteps({ companies: 2, invited: true })).toMatchObject([{ title: "Add the rest of your companies (2 so far)", done: false }, { done: true }]);
    expect(setupSteps({ companies: SETUP_COMPANIES, invited: true }).every((s) => s.done)).toBe(true);
  });

  it("puts removing the samples before inviting, once the club's own companies are in, and waits for someone to join", () => {
    expect(setupSteps({ companies: 0, samples: 10, invited: false }).map((s) => s.key)).toEqual(["companies", "invite"]);
    expect(setupSteps({ companies: 9, samples: 10, invited: false, waiting: "robin@example.org" })).toMatchObject([
      { key: "companies", done: true },
      { key: "samples", title: "Remove the 10 sample companies", done: false },
      { key: "invite", title: "robin@example.org is invited and has not joined yet", done: false },
    ]);
  });

  it("remembers Hide per workspace", () => {
    const cookie = withSetupHidden(withSetupHidden(undefined, "one"), "two");
    expect(setupHidden(cookie, "one")).toBe(true);
    expect(setupHidden(cookie, "two")).toBe(true);
    expect(setupHidden(cookie, "three")).toBe(false);
    expect(setupHidden(undefined, "one")).toBe(false);
  });
});

describe("what an owner has left", () => {
  // A workspace with nobody else in it and nothing on the board.
  const OWNER = { userId: "ownerA", workspaceId: "fresh", role: "owner" as const };
  const now = new Date();
  beforeEach(async () => {
    await resetAndSeed();
    await prisma.workspace.deleteMany({ where: { id: "fresh" } });
    await prisma.workspace.create({ data: { id: "fresh", name: "Fresh Club", slug: "fresh-club", createdAt: now, memberships: { create: { id: "fresh-owner", userId: "ownerA", role: "owner", createdAt: now } } } });
  });
  afterAll(async () => {
    await prisma.workspace.deleteMany({ where: { id: "fresh" } });
    await prisma.$disconnect();
  });

  it("does not count samples as the club's own companies, and is done once both steps are", async () => {
    const preview = await previewImport(OWNER, SAMPLE_CSV, null);
    if (!preview.ok) throw new Error(preview.error);
    const form = new FormData();
    for (const [k, v] of Object.entries({ workspaceId: "fresh", sample: "1", mapping: JSON.stringify(preview.data.mapping), skip: "[]", seen: "[]" })) form.set(k, v);
    expect(await asUser("ownerA", () => runImport(null, form))).toMatchObject({ ok: true, data: { imported: 10 } });
    const samples = (await liveSampleCompanies(OWNER)).map((c) => c.id);
    expect(await onlySamples(OWNER)).toBe(true);
    expect(await setupLeft(OWNER, samples, now)).toMatchObject({ waiting: null, steps: [{ key: "companies", title: "Add your own companies", done: false }, { key: "invite", done: false }] });

    for (let i = 0; i < SETUP_COMPANIES; i++) await createCompany(OWNER, { name: `Real Company ${i}` });
    expect(await onlySamples(OWNER)).toBe(false);
    expect(await setupLeft(OWNER, samples, now)).toMatchObject({ steps: [{ key: "companies", done: true }, { key: "samples", done: false }, { key: "invite", done: false }] });

    // An invitation keeps the step open until the person joins.
    await prisma.invitation.create({ data: { id: "fresh-invite", workspaceId: "fresh", email: "robin@example.org", role: "member", status: "pending", inviterId: "ownerA", createdAt: now, expiresAt: new Date(now.getTime() + 86_400_000) } });
    expect(await hasInvited("fresh", now)).toBe(true);
    expect(await setupLeft(OWNER, [], now)).toMatchObject({ waiting: { email: "robin@example.org" }, steps: [{ done: true }, { key: "invite", done: false }] });

    await prisma.membership.create({ data: { id: "fresh-officer", workspaceId: "fresh", userId: "officerA", role: "member", createdAt: now } });
    expect(await hasInvited("fresh", now)).toBe(true);
    expect(await setupLeft(OWNER, samples, now)).toMatchObject({ waiting: null, steps: [{}, { key: "samples", done: false }, { done: true }] });
    expect(await setupLeft(OWNER, [], now)).toBeNull();
  });
});
