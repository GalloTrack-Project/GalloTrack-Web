-- ============================================================================
-- ROLLBACK for 20261229000000_bulk_import.sql
-- Removes the bulk import RPC functions only. No table data is touched.
-- ============================================================================

DROP FUNCTION IF EXISTS public.import_bulk_matches(jsonb);
DROP FUNCTION IF EXISTS public.import_bulk_fowls(jsonb);
