-- ==============================================================================
-- Migration: Idempotent Profile Photo Permission Delegation for Supabase Storage RLS
-- Target: Supabase PostgreSQL (Project ref: rnfvudxqcwcwilcyicow)
-- Status: Ready for review & manual apply (DO NOT auto-deploy without approval)
-- ==============================================================================

BEGIN;

-- 1. Pastikan kolom `permissions` tersedia pada `public.cms_staff`
ALTER TABLE public.cms_staff
  ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}'::text[];

-- 2. Batasi isi array permissions hanya pada izin delegasi yang sah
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

-- 3. Pastikan client (anon / authenticated) tetap tidak dapat memodifikasi `cms_staff`
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cms_staff FROM PUBLIC, anon, authenticated;

-- 4. Helper terpusat untuk memeriksa hak baca foto profil (super_admin atau admin terdelegasi)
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

-- 5. Perbarui policy SELECT bucket privat `food-history-images` secara idempoten
--    Hanya mengizinkan baca pada prefix foto profil (`users/%/profile/%`),
--    sehingga foto scan makanan pengguna tetap terisolasi.
DROP POLICY IF EXISTS "Users can view their own media" ON storage.objects;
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

COMMIT;
