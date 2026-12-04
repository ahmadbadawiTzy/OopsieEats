-- ==============================================================================
-- OopsieEats — Staged Migration: Backward-Compatible Firebase TPA Storage RLS
-- Target Project: rnfvudxqcwcwilcyicow (Production)
-- ==============================================================================
-- DO NOT APPLY IN PRODUCTION UNTIL PREREQUISITES ARE MET:
--   1. Supabase Dashboard -> Authentication -> Third-Party Auth -> Firebase:
--      Enable with Firebase Project ID: nutriview-943cd.
--   2. Ensure existing & newly registered Firebase users receive custom claim
--      `role: "authenticated"` via server-side provisioning (Cloud Function / Admin SDK).
--   3. Keep legacy `NutriView Client *` policies active during transition so old
--      Play Store APK versions continue operating without interruption.
-- ==============================================================================

BEGIN;

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Verified Firebase subject extractor (RS256 JWT issued by Firebase project nutriview-943cd)
CREATE OR REPLACE FUNCTION public.oopsieeats_firebase_sub()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN (auth.jwt() ->> 'iss') = 'https://securetoken.google.com/nutriview-943cd'
     AND (auth.jwt() ->> 'aud') = 'nutriview-943cd'
     AND COALESCE(auth.jwt() ->> 'sub', '') <> ''
    THEN auth.jwt() ->> 'sub'
    ELSE NULL
  END;
$$;

-- Strict mobile folder ownership check ({firebase_uid}/(profile|{meal_id})/...)
CREATE OR REPLACE FUNCTION public.oopsieeats_is_mobile_owner(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] = public.oopsieeats_firebase_sub()
    AND object_name ~ '^[a-zA-Z0-9_-]+/(profile|[0-9]+)/(profile|food)_[0-9]+\.(jpg|jpeg|png|webp)$';
$$;

-- Phase A: Add strict Firebase TPA ownership policies for `authenticated` role
DROP POLICY IF EXISTS "Firebase TPA Mobile Select" ON storage.objects;
CREATE POLICY "Firebase TPA Mobile Select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'food-history-images'
    AND public.oopsieeats_is_mobile_owner(name)
  );

DROP POLICY IF EXISTS "Firebase TPA Mobile Insert" ON storage.objects;
CREATE POLICY "Firebase TPA Mobile Insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'food-history-images'
    AND public.oopsieeats_is_mobile_owner(name)
  );

DROP POLICY IF EXISTS "Firebase TPA Mobile Update" ON storage.objects;
CREATE POLICY "Firebase TPA Mobile Update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'food-history-images'
    AND public.oopsieeats_is_mobile_owner(name)
  )
  WITH CHECK (
    bucket_id = 'food-history-images'
    AND public.oopsieeats_is_mobile_owner(name)
  );

DROP POLICY IF EXISTS "Firebase TPA Mobile Delete" ON storage.objects;
CREATE POLICY "Firebase TPA Mobile Delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'food-history-images'
    AND public.oopsieeats_is_mobile_owner(name)
  );

COMMIT;

-- ==============================================================================
-- Phase B (DEFERRED — ONLY AFTER OLD PLAY STORE APK IS RETIRED):
--   DROP POLICY IF EXISTS "NutriView Client Select" ON storage.objects;
--   DROP POLICY IF EXISTS "NutriView Client Upload" ON storage.objects;
--   DROP POLICY IF EXISTS "NutriView Client Update" ON storage.objects;
--   DROP POLICY IF EXISTS "NutriView Client Delete" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can view their own food images" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can upload their own food images" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can update their own food images" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can delete their own food images" ON storage.objects;
-- ==============================================================================
