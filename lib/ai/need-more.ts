import { AI_WINDOW_DAYS } from "@/lib/ai/run";
import { dbNow } from "@/lib/claims";
import { DAY_MS } from "@/lib/dates";
import { withTenant, type Tenant } from "@/lib/db";

// "Need more?" in Settings: after a workspace runs into an AI limit, its owners are asked whether
// the club would pay for more calls. The answer is a row in the same log as the limit hits
// (AiLimitEvent). Nothing is charged and nothing is sent anywhere: it is a question, so the person
// running Coppice can see whether a paid plan is worth building.

export const NEED_MORE_ANSWERS = ["YES", "MAYBE", "NO"] as const;
export type NeedMoreAnswer = (typeof NEED_MORE_ANSWERS)[number];

const KIND = { YES: "WOULD_PAY_YES", MAYBE: "WOULD_PAY_MAYBE", NO: "WOULD_PAY_NO" } as const;
const ANSWER_OF = { WOULD_PAY_YES: "YES", WOULD_PAY_MAYBE: "MAYBE", WOULD_PAY_NO: "NO" } as const;
const ANSWER_KINDS = Object.values(KIND);

export type NeedMoreState = {
  // Someone in this workspace was refused at a limit in the last 30 days.
  hitRecently: boolean;
  // This person's latest answer in the last 30 days, if they gave one.
  answer: NeedMoreAnswer | null;
};

export async function needMoreState(tenant: Tenant): Promise<NeedMoreState> {
  const since = new Date((await dbNow()).getTime() - AI_WINDOW_DAYS * DAY_MS);
  return withTenant(tenant, async (tx) => {
    const recent = { workspaceId: tenant.workspaceId, createdAt: { gte: since } };
    const hit = await tx.aiLimitEvent.findFirst({ where: { ...recent, kind: { notIn: ANSWER_KINDS } }, select: { id: true } });
    const answered = await tx.aiLimitEvent.findFirst({
      where: { ...recent, userId: tenant.userId, kind: { in: ANSWER_KINDS } },
      orderBy: { createdAt: "desc" },
      select: { kind: true },
    });
    return { hitRecently: hit !== null, answer: answered ? ANSWER_OF[answered.kind as keyof typeof ANSWER_OF] : null };
  });
}

// The caller has checked that the tenant owns the workspace.
export async function recordNeedMore(tenant: Tenant, answer: NeedMoreAnswer): Promise<void> {
  const now = await dbNow();
  await withTenant(tenant, (tx) => tx.aiLimitEvent.create({ data: { workspaceId: tenant.workspaceId, userId: tenant.userId, kind: KIND[answer], createdAt: now } }));
}
