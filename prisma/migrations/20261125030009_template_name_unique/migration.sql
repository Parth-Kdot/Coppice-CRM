-- Template names: one per workspace, whatever the case. Additive only: one new index, nothing
-- existing changes. lib/templates.ts already refuses a name that is taken (archived templates
-- count too), but that is a read and then a write, so two owners saving the same name at the same
-- instant could both get through. This index closes that race: the second save fails in the
-- database and the app shows it the same "already called" message.
--
-- Hand-written (rule 1.11 allows raw SQL in migrations). Prisma can't express an index on
-- lower(name), so schema.prisma only carries a comment about it.

-- If a workspace already holds two templates whose names differ only in case, stop with a plain
-- message instead of Postgres's own unique-violation error, so whoever runs the migration knows
-- what to fix: rename one of each pair in Settings, then run it again. Archiving is not enough,
-- because archived templates keep their names and count here too. Nothing has been changed when
-- this refuses.
DO $$
DECLARE
  repeated integer;
BEGIN
  SELECT count(DISTINCT "workspaceId") INTO repeated
  FROM (
    SELECT "workspaceId"
    FROM "Template"
    GROUP BY "workspaceId", lower("name")
    HAVING count(*) > 1
  ) AS clashes;
  IF repeated > 0 THEN
    RAISE EXCEPTION 'Template names repeat in % workspaces; rename one of each pair first (archived ones count too)', repeated;
  END IF;
END
$$;

-- CreateIndex
CREATE UNIQUE INDEX "Template_workspaceId_lower_name_key" ON "Template"("workspaceId", lower("name"));
