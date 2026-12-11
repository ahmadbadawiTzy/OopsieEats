-- Memperketat policy anon pada bucket food-history-images agar folder `profile/`
-- tidak dapat diakses/diubah/dihapus secara anonim tanpa Firebase ID Token.
-- Operasi foto profil sekarang ditangani melalui Edge Function `user-account-service`.

DROP POLICY IF EXISTS "NutriView Client Select" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Upload" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Update" ON storage.objects;
DROP POLICY IF EXISTS "NutriView Client Delete" ON storage.objects;

CREATE POLICY "NutriView Client Select" ON storage.objects
  FOR SELECT TO public
  USING (
    bucket_id = 'food-history-images'::text
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );

CREATE POLICY "NutriView Client Upload" ON storage.objects
  FOR INSERT TO public
  WITH CHECK (
    bucket_id = 'food-history-images'::text
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );

CREATE POLICY "NutriView Client Update" ON storage.objects
  FOR UPDATE TO public
  USING (
    bucket_id = 'food-history-images'::text
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );

CREATE POLICY "NutriView Client Delete" ON storage.objects
  FOR DELETE TO public
  USING (
    bucket_id = 'food-history-images'::text
    AND name ~ '^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$'::text
  );
