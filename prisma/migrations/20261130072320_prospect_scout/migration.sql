-- Prospect Scout (AI feature 2, second half): an owner marks approved research pages as Scout pages
-- with a lane, runs one AI call over up to four of them, and code keeps only the companies whose
-- quote is really on a page. Members add a suggestion as a company or set it aside. Additive only:
-- two new enum types, one nullable column and three new tenant tables, with row-level security at
-- the bottom of this file. The AiFeature value is added in its own migration just before this one.

-- CreateEnum
CREATE TYPE "ProspectLane" AS ENUM ('PEER_SPONSORS', 'CAMPUS_RECRUITERS', 'LOCAL_EMPLOYERS', 'SIMILAR_COMPANIES');

-- CreateEnum
CREATE TYPE "ProspectStatus" AS ENUM ('NEW', 'ADDED', 'SET_ASIDE');

-- AlterTable
ALTER TABLE "ResearchSource" ADD COLUMN     "scoutLane" "ProspectLane";

-- CreateTable
CREATE TABLE "ProspectRun" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "status" "BriefStatus" NOT NULL,
    "model" TEXT,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT statement_timestamp(),

    CONSTRAINT "ProspectRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProspectRunPage" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "lane" "ProspectLane" NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "finalUrl" TEXT,
    "fetchedAt" TIMESTAMPTZ(3),
    "skipReason" TEXT,
    "sha256" TEXT,
    "text" TEXT,
    "injection" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "inboxes" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "ProspectRunPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProspectCandidate" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "website" TEXT,
    "domainKey" TEXT,
    "lane" "ProspectLane" NOT NULL,
    "quote" TEXT NOT NULL,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "lookalikeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ProspectStatus" NOT NULL DEFAULT 'NEW',
    "companyId" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT statement_timestamp(),

    CONSTRAINT "ProspectCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProspectRun_workspaceId_createdAt_idx" ON "ProspectRun"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "ProspectRun_workspaceId_createdById_createdAt_idx" ON "ProspectRun"("workspaceId", "createdById", "createdAt");

-- CreateIndex
CREATE INDEX "ProspectRun_createdById_idx" ON "ProspectRun"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "ProspectRun_id_workspaceId_key" ON "ProspectRun"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "ProspectRunPage_runId_workspaceId_idx" ON "ProspectRunPage"("runId", "workspaceId");

-- CreateIndex
CREATE INDEX "ProspectRunPage_workspaceId_idx" ON "ProspectRunPage"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProspectRunPage_runId_position_key" ON "ProspectRunPage"("runId", "position");

-- CreateIndex
CREATE INDEX "ProspectCandidate_workspaceId_status_createdAt_idx" ON "ProspectCandidate"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ProspectCandidate_runId_workspaceId_idx" ON "ProspectCandidate"("runId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProspectCandidate_id_workspaceId_key" ON "ProspectCandidate"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ProspectCandidate_workspaceId_nameKey_key" ON "ProspectCandidate"("workspaceId", "nameKey");

-- AddForeignKey
ALTER TABLE "ProspectRun" ADD CONSTRAINT "ProspectRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectRun" ADD CONSTRAINT "ProspectRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectRunPage" ADD CONSTRAINT "ProspectRunPage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectRunPage" ADD CONSTRAINT "ProspectRunPage_runId_workspaceId_fkey" FOREIGN KEY ("runId", "workspaceId") REFERENCES "ProspectRun"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectCandidate" ADD CONSTRAINT "ProspectCandidate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectCandidate" ADD CONSTRAINT "ProspectCandidate_runId_workspaceId_fkey" FOREIGN KEY ("runId", "workspaceId") REFERENCES "ProspectRun"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- =============================================================================================
-- Grants and row-level security (hand-written; raw SQL is allowed in migrations).
-- app_user gets these rights through the default privileges in tenant_rls already; they are
-- granted here as well so the tables never depend on which role ran the migration.
-- =============================================================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON "ProspectRun", "ProspectRunPage", "ProspectCandidate" TO app_user;

-- Runs fetch outside pages and spend the workspace's shared AI quota, so only owners may start one
-- (write a run or its pages). Every member can read them. Same split as ResearchSource.
ALTER TABLE "ProspectRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProspectRun" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON "ProspectRun" FOR SELECT
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_member_of_current_workspace()));
CREATE POLICY owner_insert ON "ProspectRun" FOR INSERT
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_owner_of_current_workspace()));
CREATE POLICY owner_update ON "ProspectRun" FOR UPDATE
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_owner_of_current_workspace()))
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_owner_of_current_workspace()));
CREATE POLICY owner_delete ON "ProspectRun" FOR DELETE
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_owner_of_current_workspace()));

ALTER TABLE "ProspectRunPage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProspectRunPage" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON "ProspectRunPage" FOR SELECT
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_member_of_current_workspace()));
CREATE POLICY owner_insert ON "ProspectRunPage" FOR INSERT
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_owner_of_current_workspace()));
CREATE POLICY owner_update ON "ProspectRunPage" FOR UPDATE
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_owner_of_current_workspace()))
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_owner_of_current_workspace()));
CREATE POLICY owner_delete ON "ProspectRunPage" FOR DELETE
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_owner_of_current_workspace()));

-- Suggestions: any member decides them (adds one as a company, or sets it aside), the same as
-- creating a company. Rows of the current workspace only, and only for its members.
ALTER TABLE "ProspectCandidate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProspectCandidate" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ProspectCandidate"
  USING ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
         AND (SELECT private.is_member_of_current_workspace()))
  WITH CHECK ("workspaceId" = (SELECT current_setting('app.workspace_id', true))
              AND (SELECT private.is_member_of_current_workspace()));
