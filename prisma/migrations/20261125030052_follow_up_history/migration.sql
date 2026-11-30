-- Follow-up history: one row each time a company's next follow-up date moves, so the company page
-- History and get_company can say who moved it, from what date to what date, and whether their
-- assistant did it. Additive only: one new table, nothing existing changes. It reuses the existing
-- "Via" enum, so no enum change. Written only by setFollowUp in lib/claims.ts.
-- "changedAt" has no default on purpose: setFollowUp passes the time Postgres returns with its
-- UPDATE (clock_timestamp(), so a move that waited for the row lock sorts after the one it waited
-- for), and Node's clock never stamps a row.

-- CreateTable
CREATE TABLE "FollowUpChange" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "fromAt" TIMESTAMPTZ(3),
    "toAt" TIMESTAMPTZ(3) NOT NULL,
    "via" "Via" NOT NULL DEFAULT 'APP',
    "changedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FollowUpChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FollowUpChange_companyId_workspaceId_changedAt_idx" ON "FollowUpChange"("companyId", "workspaceId", "changedAt");

-- CreateIndex
CREATE INDEX "FollowUpChange_workspaceId_changedAt_idx" ON "FollowUpChange"("workspaceId", "changedAt");

-- CreateIndex
CREATE INDEX "FollowUpChange_changedById_idx" ON "FollowUpChange"("changedById");

-- AddForeignKey
ALTER TABLE "FollowUpChange" ADD CONSTRAINT "FollowUpChange_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpChange" ADD CONSTRAINT "FollowUpChange_companyId_workspaceId_fkey" FOREIGN KEY ("companyId", "workspaceId") REFERENCES "Company"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpChange" ADD CONSTRAINT "FollowUpChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================================
-- Grants and row-level security (hand-written; rule 1.11 allows raw SQL in migrations).
-- The default privileges from tenant_rls give app_user all four rights on a new table; history is
-- append only, so update and delete are taken away again. Every member of the workspace can read
-- the rows, as with stage moves. Same policy as StageChange (companies_core): a row is visible and
-- writable only inside withTenant, for the workspace it belongs to, by a member of that workspace.
-- The company foreign key on ("companyId", "workspaceId") keeps a row from naming another
-- workspace's company. Deleting a workspace or a company removes its rows through the foreign keys.
-- =============================================================================================
GRANT SELECT, INSERT ON "FollowUpChange" TO app_user;
REVOKE UPDATE, DELETE ON "FollowUpChange" FROM app_user;

ALTER TABLE "FollowUpChange" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FollowUpChange" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "FollowUpChange"
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_member_of_current_workspace()))
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_member_of_current_workspace()));
