-- Four additions the running app ignores until the new code is deployed, so this can be applied first:
--
-- 1. workspace."timeZone": the zone a club's "today", due dates and times use. Existing workspaces keep
--    the zone the app used for everyone until now.
-- 2. workspace."deletedAt": an owner's delete becomes a mark, recoverable for seven days.
-- 3. membership."ownerSince": when each owner became one, kept by a trigger. The owner who has held it
--    longest can't be demoted or removed by the others (lib/workspaces.ts).
-- 4. "SiteCounter": counts that belong to the whole site (new demo copies an hour, AI calls a day).
--
-- and an index for "everything this workspace sent between two days".
--
-- Rollback, once no deployed code reads them: DROP TRIGGER membership_owner_since ON membership; DROP
-- FUNCTION membership_owner_since(); ALTER TABLE "membership" DROP COLUMN "ownerSince"; DROP TABLE "SiteCounter"; DROP INDEX
-- "Outreach_workspaceId_sentAt_idx"; ALTER TABLE "workspace" DROP COLUMN "timeZone", DROP COLUMN
-- "deletedAt". Before dropping "deletedAt", delete or restore the workspaces that have it set, or they
-- open again.

-- AlterTable
ALTER TABLE "workspace" ADD COLUMN     "deletedAt" TIMESTAMPTZ(3),
ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'America/Indiana/Indianapolis';

-- The claim SQL converts with this name, so one Postgres doesn't know must never be stored: timezone()
-- raises an error for it, which refuses the write.
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_timeZone_known"
  CHECK (timezone("timeZone", TIMESTAMPTZ '2026-01-01 00:00:00+00') IS NOT NULL);

-- AlterTable
ALTER TABLE "membership" ADD COLUMN     "ownerSince" TIMESTAMPTZ(3);

-- Owners today have been so since they joined, as far as anyone can tell.
UPDATE "membership" SET "ownerSince" = "createdAt" WHERE 'owner' = ANY (string_to_array(role, ','));

-- Better Auth writes the role; this keeps the date beside it, for code that knows nothing of the column.
CREATE FUNCTION public.membership_owner_since() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT ('owner' = ANY (string_to_array(NEW.role, ','))) THEN
    NEW."ownerSince" := NULL;
  ELSIF TG_OP = 'INSERT' OR NOT ('owner' = ANY (string_to_array(OLD.role, ','))) OR OLD."ownerSince" IS NULL THEN
    NEW."ownerSince" := clock_timestamp();
  ELSE
    NEW."ownerSince" := OLD."ownerSince";
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER membership_owner_since
BEFORE INSERT OR UPDATE OF role, "ownerSince" ON public.membership
FOR EACH ROW EXECUTE FUNCTION public.membership_owner_since();

-- CreateTable
CREATE TABLE "SiteCounter" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "SiteCounter_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "Outreach_workspaceId_sentAt_idx" ON "Outreach"("workspaceId", "sentAt");

-- The default privileges of tenant_rls already give app_user this; said again so it doesn't depend on
-- which role runs the migration. Its row-level security is in the next migration, auth_tables_rls.
GRANT SELECT, INSERT, UPDATE, DELETE ON "SiteCounter" TO app_user;
