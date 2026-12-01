-- Gallery metadata and Storage access controls for Sandy's Mehndique.
-- Apply 20261122_admin_dashboard.sql first; this migration relies on public.admin_users.
-- Assumes the public Storage bucket mehendi-gallery already exists; this file does not create it.

BEGIN;

CREATE TABLE IF NOT EXISTS public.gallery_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (
    category IN ('bridal', 'engagement', 'simple', 'traditional', 'party', 'arabic', 'baby-shower')
  ),
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 20971520),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (split_part(storage_path, '/', 1) = category)
);

CREATE INDEX IF NOT EXISTS gallery_images_category_created_at_idx
  ON public.gallery_images (category, created_at DESC);

ALTER TABLE public.gallery_images ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.gallery_images FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.gallery_images TO anon, authenticated;
GRANT INSERT, DELETE ON TABLE public.gallery_images TO authenticated;

DROP POLICY IF EXISTS gallery_images_public_select ON public.gallery_images;
CREATE POLICY gallery_images_public_select
  ON public.gallery_images
  AS PERMISSIVE
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS gallery_images_admin_insert ON public.gallery_images;
DROP POLICY IF EXISTS gallery_images_admin_insert_guard ON public.gallery_images;
CREATE POLICY gallery_images_admin_insert
  ON public.gallery_images
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY gallery_images_admin_insert_guard
  ON public.gallery_images
  AS RESTRICTIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS gallery_images_admin_delete ON public.gallery_images;
DROP POLICY IF EXISTS gallery_images_admin_delete_guard ON public.gallery_images;
CREATE POLICY gallery_images_admin_delete
  ON public.gallery_images
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY gallery_images_admin_delete_guard
  ON public.gallery_images
  AS RESTRICTIVE
  FOR DELETE
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );

-- Public-bucket reads use the bucket's public URL. These policies govern writes only.
-- The restrictive guards apply to app-facing roles and explicitly pass through all other buckets.
DROP POLICY IF EXISTS gallery_storage_admin_insert ON storage.objects;
DROP POLICY IF EXISTS gallery_storage_admin_insert_guard ON storage.objects;
CREATE POLICY gallery_storage_admin_insert
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'mehendi-gallery'
    AND split_part(name, '/', 1) IN ('bridal', 'engagement', 'simple', 'traditional', 'party', 'arabic', 'baby-shower')
    AND EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY gallery_storage_admin_insert_guard
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id <> 'mehendi-gallery'
    OR (
      split_part(name, '/', 1) IN ('bridal', 'engagement', 'simple', 'traditional', 'party', 'arabic', 'baby-shower')
      AND EXISTS (
        SELECT 1
        FROM public.admin_users AS admins
        WHERE admins.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS gallery_storage_admin_update ON storage.objects;
DROP POLICY IF EXISTS gallery_storage_admin_update_guard ON storage.objects;
CREATE POLICY gallery_storage_admin_update
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'mehendi-gallery'
    AND EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    bucket_id = 'mehendi-gallery'
    AND EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY gallery_storage_admin_update_guard
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO anon, authenticated
  USING (
    bucket_id <> 'mehendi-gallery'
    OR EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    bucket_id <> 'mehendi-gallery'
    OR EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS gallery_storage_admin_delete ON storage.objects;
DROP POLICY IF EXISTS gallery_storage_admin_delete_guard ON storage.objects;
CREATE POLICY gallery_storage_admin_delete
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'mehendi-gallery'
    AND EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY gallery_storage_admin_delete_guard
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon, authenticated
  USING (
    bucket_id <> 'mehendi-gallery'
    OR EXISTS (
      SELECT 1
      FROM public.admin_users AS admins
      WHERE admins.user_id = (SELECT auth.uid())
    )
  );

COMMIT;
