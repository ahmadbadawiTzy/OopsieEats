-- =============================================================================
-- OopsieEats — local-harness mirror of the PROPOSED Supabase Storage RLS fix
-- (never applied to production; production apply requires explicit approval)
--
-- Bucket: food-history-images (private)
-- Auth:   Firebase third-party JWTs; ownership via (auth.jwt() ->> 'sub') because
--         Firebase UIDs are NOT UUIDs (auth.uid() cast would fail).
-- Scope:
--   * mobile app objects  -> {firebase_uid}/...
--   * web-cms objects     -> cms-media/{staff_uid}/...  (staff-gated for read)
-- =============================================================================

-- Bucket (local only; production bucket already exists and is private)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'food-history-images', 'food-history-images', false, 5242880,
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Staff allowlist for CMS media (local stand-in for the role lookup the
-- production design requires; see docs/DEPLOYMENT_SUPABASE.md).
CREATE TABLE IF NOT EXISTS public.cms_staff (
  uid        text PRIMARY KEY,
  role       text NOT NULL CHECK (role IN ('content_editor', 'admin', 'super_admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cms_staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cms_staff_read_own ON public.cms_staff;
CREATE POLICY cms_staff_read_own ON public.cms_staff
  FOR SELECT TO anon, authenticated
  USING ((auth.jwt() ->> 'sub') = uid);

-- Valid Firebase token (Spark tier: no `role` claim; runs as anon + jwt claims)
CREATE OR REPLACE FUNCTION public.oopsieeats_firebase_sub()
RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER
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

-- Owner check for `{uid}/...` (mobile) and `cms-media/{uid}/...` (web-cms).
-- Rejects `..` traversal segments outright.
CREATE OR REPLACE FUNCTION public.oopsieeats_is_firebase_owner(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND object_name NOT LIKE '%..%'
    AND (
      (storage.foldername(object_name))[1] = public.oopsieeats_firebase_sub()
      OR (
        (storage.foldername(object_name))[1] = 'cms-media'
        AND (storage.foldername(object_name))[2] = public.oopsieeats_firebase_sub()
      )
    );
$$;

-- CMS media is staff-only for readers who do not own the folder.
CREATE OR REPLACE FUNCTION public.oopsieeats_is_cms_staff_reader(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] = 'cms-media'
    AND public.oopsieeats_firebase_sub() IN (SELECT uid FROM public.cms_staff);
$$;

-- Replace every storage.objects policy (explicit per-operation, idempotent)
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
  LOOP
    EXECUTE format('DROP POLICY %I ON storage.objects', p.policyname);
  END LOOP;
END $$;

-- SELECT: own folder OR staff-readable cms-media
CREATE POLICY "Users can view their own media"
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_firebase_owner(name)
    OR public.oopsieeats_is_cms_staff_reader(name)
  )
);

-- INSERT: own folder only (incl. cms-media/{own_uid}/...)
CREATE POLICY "Users can upload their own media"
ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
);

-- UPDATE: needed for upsert=true uploads into own folder
CREATE POLICY "Users can update their own media"
ON storage.objects FOR UPDATE TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
)
WITH CHECK (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
);

-- DELETE: own folder only
CREATE POLICY "Users can delete their own media"
ON storage.objects FOR DELETE TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
);

-- Verification aid (run by harness): count of policies left on storage.objects
CREATE OR REPLACE FUNCTION public.oopsieeats_policy_count()
RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT count(*)::integer FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects';
$$;
