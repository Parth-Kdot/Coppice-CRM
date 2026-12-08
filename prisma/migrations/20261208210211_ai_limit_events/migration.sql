-- AI limit log: a row when an AI call is refused at a limit, and an owner's answer to "Need more?".

-- CreateEnum
CREATE TYPE "AiLimitEventKind" AS ENUM ('WORKSPACE_LIMIT', 'PERSON_DAILY', 'PROVIDER_QUOTA', 'WOULD_PAY_YES', 'WOULD_PAY_MAYBE', 'WOULD_PAY_NO');

-- CreateTable
CREATE TABLE "AiLimitEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "AiLimitEventKind" NOT NULL,
    "feature" "AiFeature",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT statement_timestamp(),

    CONSTRAINT "AiLimitEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiLimitEvent_workspaceId_createdAt_idx" ON "AiLimitEvent"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "AiLimitEvent_userId_idx" ON "AiLimitEvent"("userId");

-- AddForeignKey
ALTER TABLE "AiLimitEvent" ADD CONSTRAINT "AiLimitEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiLimitEvent" ADD CONSTRAINT "AiLimitEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================================
-- Grants and row-level security (hand-written; raw SQL is allowed in migrations).
-- Additive only: one new enum type and one new tenant table.
-- The log is written once and never changed, so app_user may read and insert, and has no update
-- or delete policy. Rows go when their workspace is deleted (the foreign key's cascade).
-- =============================================================================================
GRANT SELECT, INSERT ON "AiLimitEvent" TO app_user;
REVOKE UPDATE, DELETE ON "AiLimitEvent" FROM app_user;

ALTER TABLE "AiLimitEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiLimitEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON "AiLimitEvent" FOR SELECT
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_member_of_current_workspace()));
CREATE POLICY tenant_insert ON "AiLimitEvent" FOR INSERT
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_member_of_current_workspace()));
