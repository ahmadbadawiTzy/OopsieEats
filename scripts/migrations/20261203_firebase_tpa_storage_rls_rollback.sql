-- ==============================================================================
-- OopsieEats — Rollback for Firebase TPA Storage RLS Migration
-- Restores exact pre-migration production storage.objects state without touching
-- existing objects or legacy NutriView Client policies.
-- ==============================================================================

BEGIN;

DROP POLICY IF EXISTS "Firebase TPA Mobile Select" ON storage.objects;
DROP POLICY IF EXISTS "Firebase TPA Mobile Insert" ON storage.objects;
DROP POLICY IF EXISTS "Firebase TPA Mobile Update" ON storage.objects;
DROP POLICY IF EXISTS "Firebase TPA Mobile Delete" ON storage.objects;

DROP FUNCTION IF EXISTS public.oopsieeats_is_mobile_owner(text);
DROP FUNCTION IF EXISTS public.oopsieeats_firebase_sub();

COMMIT;
