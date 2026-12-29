# Bulk Import Deployment Guide

Feature branch: `feat/bulk-import` -> PR to `develop`.

The feature needs two database functions for transactional, all-or-nothing saves:

- `supabase/migrations/20261229000000_bulk_import.sql`
- Rollback: `supabase/rollbacks/20261229000000_bulk_import.rollback.sql`

The app works for previewing/parsing before the migration is applied, but **Confirm import will show "database migration has not been applied"** until the SQL is executed.

## Non-production test (completed before merge)

The migration and rollback were applied and verified on an isolated local PostgreSQL 16 test database (separate temporary cluster, not the production project):

- Same-file Cock/Hen parent linking via `sire_id` / `dam_id`
- Existing-farm parent linking
- Cross-farm parent rejection
- Batch rollback when a later row fails (all-or-nothing)
- Valid match insert with Cock snapshot + owner scoping
- Hen match rejection
- Match batch rollback on a later invalid row
- RLS owner isolation
- Rollback SQL removes both functions, then migration re-applies cleanly

## Applying to staging first

1. Open the staging Supabase project -> **SQL Editor**.
2. Run preflight checks (expect `false` for both function names):
   ```sql
   SELECT
     to_regprocedure('public.import_bulk_fowls(jsonb)') AS fowls_fn,
     to_regprocedure('public.import_bulk_matches(jsonb)') AS matches_fn;
   ```
3. Paste the full contents of `supabase/migrations/20261229000000_bulk_import.sql` and click **Run**.
4. Run verification (expect both functions present and `authenticated` execute grant):
   ```sql
   SELECT
     to_regprocedure('public.import_bulk_fowls(jsonb)') AS fowls_fn,
     to_regprocedure('public.import_bulk_matches(jsonb)') AS matches_fn;

   SELECT routine_name, grantee, privilege_type
   FROM information_schema.routine_privileges
   WHERE routine_schema = 'public'
     AND routine_name IN ('import_bulk_fowls', 'import_bulk_matches')
   ORDER BY routine_name, grantee;
   ```
5. Point the app at staging (`NEXT_PUBLIC_APP_ENV=staging` + staging Supabase env values) and test:
   - Download both CSV templates from **Dashboard -> Export & Reports -> Import chickens / match logs**
   - Import chickens with a same-file Cock/Hen parent pair
   - Import a match for a Cock; confirm a Hen row is rejected
   - Verify duplicate match rows show warning checkboxes and default to skipped
   - Verify an intentionally broken batch saves zero rows
6. Only after staging passes, repeat steps 1-4 in the production Supabase project, then merge/deploy the PR.

## Rollback

1. Open Supabase project -> SQL Editor.
2. Paste and run `supabase/rollbacks/20261229000000_bulk_import.rollback.sql`:
   ```sql
   DROP FUNCTION IF EXISTS public.import_bulk_matches(jsonb);
   DROP FUNCTION IF EXISTS public.import_bulk_fowls(jsonb);
   ```
3. Verify both `to_regprocedure(...)` checks return `NULL`. No table data is changed by rollback.
