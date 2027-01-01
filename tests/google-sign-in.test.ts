import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { GOOGLE_TOKENS, signInWithGoogle } from "./helpers/google";
import { resetAndSeed } from "./helpers/seed";

// Signing in with Google, start to finish, and how Google's tokens are stored (lib/auth.ts
// account.encryptOAuthTokens).

const PERSON = { sub: "google-123", email: "ownera@example.com", name: "Owner A" };
const accounts = () => prisma.account.findMany({ where: { accountId: PERSON.sub }, select: { userId: true, accessToken: true, refreshToken: true } });
const sessionUser = async (cookie: string) => (await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.id;

beforeEach(resetAndSeed);
afterAll(() => prisma.$disconnect());

describe("Google sign-in", () => {
  it("someone whose tokens were stored as plain text still signs in to the same account, and they are encrypted from then on", async () => {
    await prisma.account.create({
      data: { id: "acc-1", accountId: PERSON.sub, providerId: "google", userId: "ownerA", accessToken: "ya29.stored-in-plain-text", refreshToken: "1//stored-in-plain-text" },
    });
    const back = await signInWithGoogle(PERSON);
    expect(back).toMatchObject({ status: 302, location: expect.stringContaining("/workspaces") });
    expect(await sessionUser(back.cookie)).toBe("ownerA");
    const [account, ...others] = await accounts();
    expect(others).toEqual([]);
    expect(account.userId).toBe("ownerA");
    for (const [stored, sent] of [[account.accessToken, GOOGLE_TOKENS.access_token], [account.refreshToken, GOOGLE_TOKENS.refresh_token]]) {
      expect(stored).toBeTruthy();
      expect(stored).not.toContain("plain");
      expect(stored).not.toBe(sent);
    }
    // And again, now that the stored ones are encrypted.
    expect(await sessionUser((await signInWithGoogle(PERSON)).cookie)).toBe("ownerA");
  });

  it("a new person gets an account with encrypted tokens", async () => {
    const back = await signInWithGoogle({ sub: PERSON.sub, email: "new@example.com", name: "New Person" });
    const userId = await sessionUser(back.cookie);
    expect(await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } })).toEqual({ email: "new@example.com", name: "New Person" });
    expect((await accounts())[0].accessToken).not.toContain("plain");
  });
});
