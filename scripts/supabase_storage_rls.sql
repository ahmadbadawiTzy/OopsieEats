-- ==============================================================================
-- OopsieEats CMS 2.0 — Hardened Supabase Storage RLS Policy
-- (Firebase Third-Party Auth + Spark Tier + Public CMS Cover Bucket)
-- ==============================================================================
-- PRASYARAT SEBELUM APPLY DI PRODUKSI:
--   1. Aktifkan Authentication -> Sign In / Providers -> Third-Party Auth -> Firebase
--      dengan Firebase Project ID: nutriview-943cd.
--   2. Isi tabel `public.cms_staff` dengan UID staf aktif (content_editor/admin/super_admin).
--   3. Jangan hapus policy lama sebelum langkah (1) aktif agar upload mobile tidak terputus.
-- ==============================================================================

-- 1a. Bucket privat `food-history-images` (foto scan makanan, profil user, media internal CMS)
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

-- 1b. Bucket publik `cms-public-media` (khusus cover artikel edukasi yang dimuat Image.network() mobile)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cms-public-media',
  'cms-public-media',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Tabel allowlist staf CMS (dikelola via Admin SDK / SQL saat promosi/suspensi/delegasi)
CREATE TABLE IF NOT EXISTS public.cms_staff (
  uid         text PRIMARY KEY,
  role        text NOT NULL CHECK (role IN ('content_editor', 'admin', 'super_admin')),
  permissions text[] NOT NULL DEFAULT '{}'::text[],
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cms_staff
  ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}'::text[];
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cms_staff_permissions_valid'
  ) THEN
    ALTER TABLE public.cms_staff
      ADD CONSTRAINT cms_staff_permissions_valid
      CHECK (permissions <@ ARRAY['articles:publish', 'users:profile_photo.read']::text[]);
  END IF;
END $$;
ALTER TABLE public.cms_staff ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cms_staff FROM PUBLIC, anon, authenticated;

-- 3. Aktifkan Row Level Security pada storage.objects
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- 4. Helper functions terpusat untuk verifikasi Firebase JWT, batas sesi 8 jam, dan peran staf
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

DROP POLICY IF EXISTS cms_staff_read_own ON public.cms_staff;
CREATE POLICY cms_staff_read_own ON public.cms_staff
  FOR SELECT TO anon, authenticated
  USING (public.oopsieeats_firebase_sub() = uid);

-- Verifikasi staf CMS: token valid + email terverifikasi + sesi <= 8 jam + terdaftar di public.cms_staff
CREATE OR REPLACE FUNCTION public.oopsieeats_is_verified_cms_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
    AND COALESCE((auth.jwt() ->> 'auth_time')::bigint, 0) >= (extract(epoch from now())::bigint - 28800)
    AND public.oopsieeats_firebase_sub() IN (SELECT uid FROM public.cms_staff);
$$;

CREATE OR REPLACE FUNCTION public.oopsieeats_is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND EXISTS (
      SELECT 1 FROM public.cms_staff
      WHERE uid = public.oopsieeats_firebase_sub() AND role = 'super_admin'
    );
$$;

-- Verifikasi akses baca foto profil pengguna:
-- Hanya super_admin atau admin yang secara eksplisit didelegasikan 'users:profile_photo.read'.
-- Staf biasa (content_editor/staff) tidak pernah memperoleh akses ini.
CREATE OR REPLACE FUNCTION public.oopsieeats_can_read_profile_photos()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND EXISTS (
      SELECT 1 FROM public.cms_staff
      WHERE uid = public.oopsieeats_firebase_sub()
        AND (
          role = 'super_admin'
          OR (role = 'admin' AND 'users:profile_photo.read' = ANY(permissions))
        )
    );
$$;

-- Kepemilikan folder konsumen mobile (`{uid}/...`, tidak boleh `cms-media/` atau traversal `..`)
CREATE OR REPLACE FUNCTION public.oopsieeats_is_mobile_owner(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_firebase_sub() IS NOT NULL
    AND object_name NOT LIKE '%..%'
    AND (storage.foldername(object_name))[1] <> 'cms-media'
    AND (storage.foldername(object_name))[1] <> 'cms-public-media'
    AND (storage.foldername(object_name))[1] = public.oopsieeats_firebase_sub();
$$;

-- Kepemilikan folder media CMS (`cms-media/{staff_uid}/...` untuk privat, `cms-public-media/{staff_uid}/...` untuk publik)
-- Memblokir konsumen biasa (`role: user`) dan mismatch bucket <-> prefix.
CREATE OR REPLACE FUNCTION public.oopsieeats_is_cms_staff_owner(object_name text, target_bucket text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND object_name NOT LIKE '%..%'
    AND object_name NOT LIKE '%\\%'
    AND (
      (target_bucket = 'cms-public-media' AND (storage.foldername(object_name))[1] = 'cms-public-media')
      OR (target_bucket = 'food-history-images' AND (storage.foldername(object_name))[1] = 'cms-media')
      OR (target_bucket IS NULL AND (storage.foldername(object_name))[1] IN ('cms-media', 'cms-public-media'))
    )
    AND (storage.foldername(object_name))[2] = public.oopsieeats_firebase_sub();
$$;

CREATE OR REPLACE FUNCTION public.oopsieeats_is_cms_staff_reader(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.oopsieeats_is_verified_cms_staff()
    AND object_name NOT LIKE '%..%'
    AND object_name NOT LIKE '%\\%'
    AND (storage.foldername(object_name))[1] IN ('cms-media', 'cms-public-media');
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

DROP POLICY IF EXISTS "CMS public cover images readable" ON storage.objects;
DROP POLICY IF EXISTS "CMS public cover images staff upload" ON storage.objects;
DROP POLICY IF EXISTS "CMS public cover images staff update" ON storage.objects;
DROP POLICY IF EXISTS "CMS public cover images staff delete" ON storage.objects;

-- 6. Bucket privat `food-history-images`
CREATE POLICY "Users can view their own media"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_reader(name)
    OR (
      public.oopsieeats_can_read_profile_photos()
      AND name NOT LIKE '%..%'
      AND (
        name LIKE 'users/%/profile/%'
        OR (
          (storage.foldername(name))[2] = 'profile'
          AND (storage.foldername(name))[1] NOT IN ('cms-media', 'cms-public-media')
        )
      )
    )
  )
);

CREATE POLICY "Users can upload their own media"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
  )
);

CREATE POLICY "Users can update their own media"
ON storage.objects FOR UPDATE
TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
  )
)
WITH CHECK (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
  )
);

CREATE POLICY "Users can delete their own media"
ON storage.objects FOR DELETE
TO anon, authenticated
USING (
  bucket_id = 'food-history-images'
  AND (
    public.oopsieeats_is_mobile_owner(name)
    OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
    OR (
      (storage.foldername(name))[1] = 'cms-media'
      AND public.oopsieeats_is_super_admin()
    )
  )
);

-- 7. Bucket publik `cms-public-media` (cover artikel edukasi)
CREATE POLICY "CMS public cover images readable"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'cms-public-media');

CREATE POLICY "CMS public cover images staff upload"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'cms-public-media'
  AND public.oopsieeats_is_cms_staff_owner(name, bucket_id)
);

CREATE POLICY "CMS public cover images staff update"
ON storage.objects FOR UPDATE
TO anon, authenticated
USING (
  bucket_id = 'cms-public-media'
  AND public.oopsieeats_is_cms_staff_owner(name, bucket_id)
)
WITH CHECK (
  bucket_id = 'cms-public-media'
  AND public.oopsieeats_is_cms_staff_owner(name, bucket_id)
);

CREATE POLICY "CMS public cover images staff delete"
ON storage.objects FOR DELETE
TO anon, authenticated
USING (
  bucket_id = 'cms-public-media'
  AND (
    public.oopsieeats_is_cms_staff_owner(name, bucket_id)
    OR public.oopsieeats_is_super_admin()
  )
);

-- These restrictive policies also apply if another permissive policy survives.
-- Keep consumer-owned folders and public cover reads on their existing paths.
DROP POLICY IF EXISTS "CMS private namespace read guard" ON storage.objects;
CREATE POLICY "CMS private namespace read guard"
ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING (
  bucket_id <> 'food-history-images'
  OR COALESCE((storage.foldername(name))[1] NOT IN ('cms-media', 'cms-public-media'), true)
  OR public.oopsieeats_is_cms_staff_reader(name)
);

DROP POLICY IF EXISTS "CMS namespace insert guard" ON storage.objects;
CREATE POLICY "CMS namespace insert guard"
ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
WITH CHECK (
  (bucket_id <> 'cms-public-media' AND (
    bucket_id <> 'food-history-images'
    OR COALESCE((storage.foldername(name))[1] NOT IN ('cms-media', 'cms-public-media'), true)
  ))
  OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
);

DROP POLICY IF EXISTS "CMS namespace update guard" ON storage.objects;
CREATE POLICY "CMS namespace update guard"
ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
USING (
  (bucket_id <> 'cms-public-media' AND (
    bucket_id <> 'food-history-images'
    OR COALESCE((storage.foldername(name))[1] NOT IN ('cms-media', 'cms-public-media'), true)
  ))
  OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
)
WITH CHECK (
  (bucket_id <> 'cms-public-media' AND (
    bucket_id <> 'food-history-images'
    OR COALESCE((storage.foldername(name))[1] NOT IN ('cms-media', 'cms-public-media'), true)
  ))
  OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
);

DROP POLICY IF EXISTS "CMS namespace delete guard" ON storage.objects;
CREATE POLICY "CMS namespace delete guard"
ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated
USING (
  (bucket_id <> 'cms-public-media' AND (
    bucket_id <> 'food-history-images'
    OR COALESCE((storage.foldername(name))[1] NOT IN ('cms-media', 'cms-public-media'), true)
  ))
  OR public.oopsieeats_is_cms_staff_owner(name, bucket_id)
  OR public.oopsieeats_is_super_admin()
);

-- ==============================================================================
-- 8. Post-Deployment Verification Queries
-- ==============================================================================
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'storage' AND tablename = 'objects'
-- ORDER BY policyname;
--
-- SELECT id, public, file_size_limit, allowed_mime_types
-- FROM storage.buckets
-- WHERE id IN ('food-history-images', 'cms-public-media');
