-- Memperketat policy RLS pada bucket `food-history-images` agar hanya pemilik
-- terautentikasi (Firebase Third-Party Auth JWT yang diverifikasi oleh
-- `public.oopsieeats_is_mobile_owner`) yang dapat membaca, mengunggah, memperbarui,
-- atau menghapus foto makanan miliknya sendiri.
--
-- Prasyarat: fungsi `public.oopsieeats_is_mobile_owner(text)` dari migrasi
-- `20261204011414_cms_staff_rls_and_delegation`.
-- CATATAN: Jangan jalankan ke database remote sebelum Edge Function
-- `user-account-service` terbaru (yang mendukung `upload-food-image`,
-- `sign-food-image`, dan `delete-food-image`) selesai di-deploy.

DROP POLICY IF EXISTS "NutriView Client Select" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Upload" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Update" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Delete" ON storage.objects;

DROP POLICY IF EXISTS "Users can view their own food images" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload their own food images" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own food images" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own food images" ON storage.objects;

CREATE POLICY "Users can view their own food images" ON storage.objects
  FOR SELECT TO authenticated, anon
  USING (
    bucket_id = 'food-history-images'::text
    AND public.oopsieeats_is_mobile_owner(name)
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );

CREATE POLICY "Users can upload their own food images" ON storage.objects
  FOR INSERT TO authenticated, anon
  WITH CHECK (
    bucket_id = 'food-history-images'::text
    AND public.oopsieeats_is_mobile_owner(name)
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );

CREATE POLICY "Users can update their own food images" ON storage.objects
  FOR UPDATE TO authenticated, anon
  USING (
    bucket_id = 'food-history-images'::text
    AND public.oopsieeats_is_mobile_owner(name)
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  )
  WITH CHECK (
    bucket_id = 'food-history-images'::text
    AND public.oopsieeats_is_mobile_owner(name)
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );

CREATE POLICY "Users can delete their own food images" ON storage.objects
  FOR DELETE TO authenticated, anon
  USING (
    bucket_id = 'food-history-images'::text
    AND public.oopsieeats_is_mobile_owner(name)
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );
