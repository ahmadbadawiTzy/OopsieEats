-- ==============================================================================
-- OopsieEats — Supabase Storage RLS Policy (Firebase Third-Party Auth + Spark Tier)
-- ==============================================================================
-- Jalankan skrip ini di Supabase Dashboard -> SQL Editor setelah mengaktifkan:
--   Authentication -> Sign In / Providers -> Third-Party Auth -> Firebase
--   dengan Firebase Project ID: nutriview-943cd
--
-- Selaras 100% dengan harness lokal:
--   scripts/local-supabase/migrations/20261128120000_oopsieeats_storage_rls.sql
-- ==============================================================================

-- 1. Pastikan bucket privat `food-history-images` terkonfigurasi ketat
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'food-history-images',
  'food-history-images',
  false,
  5242880, -- Maksimal 5 MB pasca-kompresi
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

-- 2. Tabel allowlist staf CMS (membatasi baca lintas-staf pada `cms-media/*` hanya untuk staf)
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

-- 3. Aktifkan Row Level Security pada storage.objects
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- 4. Helper functions terpusat untuk verifikasi Firebase JWT & kepemilikan folder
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

CREATE OR REPLACE FUNCTION public.oopsieeats_is_firebase_owner(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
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

CREATE OR REPLACE FUNCTION public.oopsieeats_is_cms_staff_reader(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] = 'cms-media'
    AND public.oopsieeats_firebase_sub() IN (SELECT uid FROM public.cms_staff);
$$;

-- 5. Hapus seluruh policy lama/transisi secara idempoten (termasuk 4 NutriView Client * permisif)
DROP POLICY IF EXISTS "NutriView Client Select" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Upload" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Update" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Delete" ON storage.objects;

DROP POLICY IF EXISTS "Users can view their own food images" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload their own food images" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own food images" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own food images" ON storage.objects;

DROP POLICY IF EXISTS "Users can view their own media" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload their own media" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own media" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own media" ON storage.objects;

-- 6. SELECT: Pemilik folder (`{uid}/...` atau `cms-media/{uid}/...`) ATAU staf CMS pada `cms-media/*`
CREATE POLICY "Users can view their own media"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_firebase_owner(name)
    OR public.oopsieeats_is_cms_staff_reader(name)
  )
);

-- 7. INSERT: Pemilik folder saja
CREATE POLICY "Users can upload their own media"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
);

-- 8. UPDATE: Pemilik folder saja (untuk upsert=true)
CREATE POLICY "Users can update their own media"
ON storage.objects FOR UPDATE
TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
)
WITH CHECK (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
);

-- 9. DELETE: Pemilik folder saja
CREATE POLICY "Users can delete their own media"
ON storage.objects FOR DELETE
TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND public.oopsieeats_is_firebase_owner(name)
);

-- ==============================================================================
-- 10. Post-Deployment Verification Queries (Jalankan secara manual setelah apply)
-- ==============================================================================
-- Pastikan hanya 4 policy baru yang aktif dan 0 policy `NutriView Client *` tersisa:
--   SELECT policyname, cmd, roles, qual, with_check
--   FROM pg_policies
--   WHERE schemaname = 'storage' AND tablename = 'objects'
--   ORDER BY policyname;
--
-- Pastikan bucket tetap privat (public = false) dengan batas 5 MB:
--   SELECT id, public, file_size_limit, allowed_mime_types
--   FROM storage.buckets
--   WHERE id = 'food-history-images';
