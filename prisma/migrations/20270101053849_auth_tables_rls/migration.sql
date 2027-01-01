-- Row-level security on the tables that had none: Better Auth's (sign-ins, accounts, signing keys, the
-- OAuth tables), workspace, membership and invitation, and the two counters. They hold rows from before
-- any workspace is known, so they can't use the tenant policy, and what a signed-in person may see of
-- them is checked in code (lib/authz.ts, lib/auth.ts). What this adds is a second lock on the door for
-- every other role: with row-level security on and a policy for app_user alone, a role such as Supabase's
-- anon or authenticated reads nothing, even if someone grants it the table by mistake. Until now only the
-- missing grant stood in the way.
--
-- app_user, the role the app connects as, sees and writes exactly what it did before, so this is safe to
-- apply while the old code runs. The policies are plain "true": one that called the private helper
-- functions would recurse, since those read membership. Not FORCEd, so the migration role (the
-- tables' owner), foreign-key checks and private.purge_expired_previous_versions() work as before.
--
-- Rollback: for each table below, DROP POLICY app_only ON public.<table>; ALTER TABLE public.<table>
-- DISABLE ROW LEVEL SECURITY. No data changes either way.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['user', 'session', 'account', 'verification', 'workspace', 'membership', 'invitation', 'rateLimit',
                           'jwks', 'oauthClient', 'oauthResource', 'oauthClientResource', 'oauthRefreshToken', 'oauthAccessToken',
                           'oauthConsent', 'oauthClientAssertion', 'McpRateLimit', 'SiteCounter'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY app_only ON public.%I FOR ALL TO app_user USING (true) WITH CHECK (true)', t);
  END LOOP;
END
$$;
