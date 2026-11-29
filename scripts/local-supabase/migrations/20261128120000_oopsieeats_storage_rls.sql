-- =============================================================================
-- OopsieEats CMS 2.0 — local-harness mirror of hardened Supabase Storage RLS
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'food-history-images', 'food-history-images', false, 5242880,
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cms-public-media', 'cms-public-media', true, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE IF NOT EXISTS public.cms_staff (
  uid        text PRIMARY KEY,
  role       text NOT NULL CHECK (role IN ('content_editor', 'admin', 'super_admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cms_staff ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS cms_staff_read_own ON public.cms_staff;
CREATE POLICY cms_staff_read_own ON public.cms_staff
  FOR SELECT TO anon, authenticated
  USING (public.oopsieeats_firebase_sub() = uid);

CREATE OR REPLACE FUNCTION public.oopsieeats_is_verified_cms_staff()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
    AND COALESCE((auth.jwt() ->> 'auth_time')::bigint, 0) >= (extract(epoch from now())::bigint - 28800)
    AND public.oopsieeats_firebase_sub() IN (SELECT uid FROM public.cms_staff);
$$;

CREATE OR REPLACE FUNCTION public.oopsieeats_is_super_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND EXISTS (
      SELECT 1 FROM public.cms_staff
      WHERE uid = public.oopsieeats_firebase_sub() AND role = 'super_admin'
    );
$$;

CREATE OR REPLACE FUNCTION public.oopsieeats_is_mobile_owner(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] <> 'cms-media'
    AND (storage.foldername(object_name))[1] <> 'cms-public-media'
    AND (storage.foldername(object_name))[1] = public.oopsieeats_firebase_sub();
$$;

CREATE OR REPLACE FUNCTION public.oopsieeats_is_cms_staff_owner(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] IN ('cms-media', 'cms-public-media')
    AND (storage.foldername(object_name))[2] = public.oopsieeats_firebase_sub();
$$;

CREATE OR REPLACE FUNCTION public.oopsieeats_is_cms_staff_reader(object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] IN ('cms-media', 'cms-public-media');
$$;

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

CREATE POLICY "Users can view their own media"
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_reader(name)
  )
);

CREATE POLICY "Users can upload their own media"
ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name)
  )
);

CREATE POLICY "Users can update their own media"
ON storage.objects FOR UPDATE TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name)
  )
)
WITH CHECK (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name)
  )
);

CREATE POLICY "Users can delete their own media"
ON storage.objects FOR DELETE TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name)
    OR (
      (storage.foldername(name))[1] = 'cms-media'
      AND public.oopsieeats_is_super_admin()
    )
  )
);

CREATE POLICY "CMS public cover images readable"
ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'cms-public-media');

CREATE POLICY "CMS public cover images staff upload"
ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'cms-public-media'
  AND public.oopsieeats_is_cms_staff_owner(name)
);

CREATE POLICY "CMS public cover images staff update"
ON storage.objects FOR UPDATE TO anon, authenticated
USING (
  bucket_id = 'cms-public-media'
  AND public.oopsieeats_is_cms_staff_owner(name)
)
WITH CHECK (
  bucket_id = 'cms-public-media'
  AND public.oopsieeats_is_cms_staff_owner(name)
);

CREATE POLICY "CMS public cover images staff delete"
ON storage.objects FOR DELETE TO anon, authenticated
USING (
  bucket_id = 'cms-public-media'
  AND (
    public.oopsieeats_is_cms_staff_owner(name)
    OR public.oopsieeats_is_super_admin()
  )
);

CREATE OR REPLACE FUNCTION public.oopsieeats_policy_count()
RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT count(*)::integer FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects';
$$;
