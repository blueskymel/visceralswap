
-- VisceralSwap Stage 2: private activity feed and photo storage
-- All activity posts and photos are scoped to private groups.

-- ------------------------------------------------------------
-- 1. Activity posts
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.activity_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  author_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_type text NOT NULL
    CHECK (activity_type IN (
      'running',
      'walking',
      'cycling',
      'gym',
      'swimming',
      'other'
    )),
  activity_date timestamptz NOT NULL DEFAULT now(),
  duration_minutes integer
    CHECK (
      duration_minutes IS NULL
      OR duration_minutes BETWEEN 1 AND 1440
    ),
  distance_km numeric(8,2)
    CHECK (
      distance_km IS NULL
      OR distance_km BETWEEN 0.01 AND 1000
    ),
  notes text
    CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_posts_group_date
  ON public.activity_posts (group_id, activity_date DESC);

CREATE INDEX IF NOT EXISTS idx_activity_posts_author
  ON public.activity_posts (author_id, created_at DESC);

ALTER TABLE public.activity_posts ENABLE ROW LEVEL SECURITY;

-- Only group members can read posts.
DROP POLICY IF EXISTS "Group members can view activity posts"
  ON public.activity_posts;

CREATE POLICY "Group members can view activity posts"
  ON public.activity_posts
  FOR SELECT
  TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

-- Members can create posts as themselves.
DROP POLICY IF EXISTS "Members can create activity posts"
  ON public.activity_posts;

CREATE POLICY "Members can create activity posts"
  ON public.activity_posts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_group_member(group_id, auth.uid())
  );

-- Authors can edit their own posts.
DROP POLICY IF EXISTS "Authors can update activity posts"
  ON public.activity_posts;

CREATE POLICY "Authors can update activity posts"
  ON public.activity_posts
  FOR UPDATE
  TO authenticated
  USING (
    author_id = auth.uid()
    AND public.is_group_member(group_id, auth.uid())
  )
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_group_member(group_id, auth.uid())
  );

-- Authors can delete their own posts.
DROP POLICY IF EXISTS "Authors can delete activity posts"
  ON public.activity_posts;

CREATE POLICY "Authors can delete activity posts"
  ON public.activity_posts
  FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    AND public.is_group_member(group_id, auth.uid())
  );

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.activity_posts TO authenticated;


-- ------------------------------------------------------------
-- 2. Activity photos
-- One optional photo per post in the initial version.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.activity_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL UNIQUE
    REFERENCES public.activity_posts(id) ON DELETE CASCADE,
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL
    CHECK (mime_type IN (
      'image/jpeg',
      'image/png',
      'image/webp'
    )),
  byte_size integer NOT NULL
    CHECK (byte_size BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_photos_group
  ON public.activity_photos (group_id);

ALTER TABLE public.activity_photos ENABLE ROW LEVEL SECURITY;

-- Group members can view photo metadata.
DROP POLICY IF EXISTS "Group members can view activity photos"
  ON public.activity_photos;

CREATE POLICY "Group members can view activity photos"
  ON public.activity_photos
  FOR SELECT
  TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

-- Only the author of the associated post can attach a photo.
DROP POLICY IF EXISTS "Authors can add activity photos"
  ON public.activity_photos;

CREATE POLICY "Authors can add activity photos"
  ON public.activity_photos
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_group_member(group_id, auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.activity_posts p
      WHERE p.id = post_id
        AND p.group_id = activity_photos.group_id
        AND p.author_id = auth.uid()
    )
  );

-- Only the author can remove photo metadata.
DROP POLICY IF EXISTS "Authors can delete activity photos"
  ON public.activity_photos;

CREATE POLICY "Authors can delete activity photos"
  ON public.activity_photos
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.activity_posts p
      WHERE p.id = post_id
        AND p.author_id = auth.uid()
    )
  );

GRANT SELECT, INSERT, DELETE
  ON public.activity_photos TO authenticated;


-- ------------------------------------------------------------
-- 3. Private Supabase Storage bucket
-- ------------------------------------------------------------

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'activity-photos',
  'activity-photos',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];


-- ------------------------------------------------------------
-- 4. Storage access policies
--
-- Object path:
-- group_id/user_id/post_id/filename
--
-- Only group members can read photos.
-- Users can upload and delete only within their own folder.
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "Group members can view activity photo files"
  ON storage.objects;

CREATE POLICY "Group members can view activity photo files"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'activity-photos'
    AND EXISTS (
      SELECT 1
      FROM public.activity_groups g
      WHERE g.id::text = (storage.foldername(name))[1]
        AND public.is_group_member(g.id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Members can upload activity photo files"
  ON storage.objects;

CREATE POLICY "Members can upload activity photo files"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'activity-photos'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND EXISTS (
      SELECT 1
      FROM public.activity_groups g
      WHERE g.id::text = (storage.foldername(name))[1]
        AND public.is_group_member(g.id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Authors can delete activity photo files"
  ON storage.objects;

CREATE POLICY "Authors can delete activity photo files"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'activity-photos'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND EXISTS (
      SELECT 1
      FROM public.activity_groups g
      WHERE g.id::text = (storage.foldername(name))[1]
        AND public.is_group_member(g.id, auth.uid())
    )
  );
