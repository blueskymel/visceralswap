
-- VisceralSwap Stage 3: comments, reactions and notifications
-- All interactions remain private to group members.

-- ------------------------------------------------------------
-- 1. Activity comments
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.activity_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL
    REFERENCES public.activity_posts(id) ON DELETE CASCADE,
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  author_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL
    CHECK (
      char_length(trim(body)) BETWEEN 1 AND 500
    ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_comments_post
  ON public.activity_comments (post_id, created_at ASC);

ALTER TABLE public.activity_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group members can view activity comments"
  ON public.activity_comments;

CREATE POLICY "Group members can view activity comments"
ON public.activity_comments
FOR SELECT
TO authenticated
USING (
  public.is_group_member(group_id, auth.uid())
);

DROP POLICY IF EXISTS "Members can create activity comments"
  ON public.activity_comments;

CREATE POLICY "Members can create activity comments"
ON public.activity_comments
FOR INSERT
TO authenticated
WITH CHECK (
  author_id = auth.uid()
  AND public.is_group_member(group_id, auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.activity_posts p
    WHERE p.id = post_id
      AND p.group_id = activity_comments.group_id
  )
);

DROP POLICY IF EXISTS "Authors can update activity comments"
  ON public.activity_comments;

CREATE POLICY "Authors can update activity comments"
ON public.activity_comments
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

DROP POLICY IF EXISTS "Authors can delete activity comments"
  ON public.activity_comments;

CREATE POLICY "Authors can delete activity comments"
ON public.activity_comments
FOR DELETE
TO authenticated
USING (
  author_id = auth.uid()
  AND public.is_group_member(group_id, auth.uid())
);

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.activity_comments TO authenticated;


-- ------------------------------------------------------------
-- 2. Activity reactions
-- One reaction per user per post.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.activity_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL
    REFERENCES public.activity_posts(id) ON DELETE CASCADE,
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  reaction_type text NOT NULL DEFAULT 'like'
    CHECK (reaction_type = 'like'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_activity_reactions_post
  ON public.activity_reactions (post_id);

ALTER TABLE public.activity_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group members can view activity reactions"
  ON public.activity_reactions;

CREATE POLICY "Group members can view activity reactions"
ON public.activity_reactions
FOR SELECT
TO authenticated
USING (
  public.is_group_member(group_id, auth.uid())
);

DROP POLICY IF EXISTS "Members can react to group activities"
  ON public.activity_reactions;

CREATE POLICY "Members can react to group activities"
ON public.activity_reactions
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND public.is_group_member(group_id, auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.activity_posts p
    WHERE p.id = post_id
      AND p.group_id = activity_reactions.group_id
  )
);

DROP POLICY IF EXISTS "Users can remove their own reactions"
  ON public.activity_reactions;

CREATE POLICY "Users can remove their own reactions"
ON public.activity_reactions
FOR DELETE
TO authenticated
USING (
  user_id = auth.uid()
  AND public.is_group_member(group_id, auth.uid())
);

GRANT SELECT, INSERT, DELETE
ON public.activity_reactions TO authenticated;


-- ------------------------------------------------------------
-- 3. Private notifications
-- Notifications are created by database triggers.
-- Users can only read their own notifications.
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  post_id uuid NOT NULL
    REFERENCES public.activity_posts(id) ON DELETE CASCADE,
  comment_id uuid
    REFERENCES public.activity_comments(id) ON DELETE SET NULL,
  reaction_id uuid
    REFERENCES public.activity_reactions(id) ON DELETE SET NULL,
  notification_type text NOT NULL
    CHECK (notification_type IN ('comment', 'reaction')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON public.notifications (recipient_id, read_at)
  WHERE read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own notifications"
  ON public.notifications;

CREATE POLICY "Users can view their own notifications"
ON public.notifications
FOR SELECT
TO authenticated
USING (
  recipient_id = auth.uid()
);

-- No direct INSERT, UPDATE or DELETE policies are provided.
-- Notification creation and read-state changes use controlled functions.

GRANT SELECT ON public.notifications TO authenticated;


-- ------------------------------------------------------------
-- 4. Automatically notify post authors about comments
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_activity_comment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.notifications (
    recipient_id,
    actor_id,
    group_id,
    post_id,
    comment_id,
    notification_type
  )
  SELECT
    p.author_id,
    NEW.author_id,
    NEW.group_id,
    NEW.post_id,
    NEW.id,
    'comment'
  FROM public.activity_posts p
  WHERE p.id = NEW.post_id
    AND p.author_id <> NEW.author_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_activity_comment_created
  ON public.activity_comments;

CREATE TRIGGER on_activity_comment_created
AFTER INSERT ON public.activity_comments
FOR EACH ROW
EXECUTE FUNCTION public.notify_activity_comment();


-- ------------------------------------------------------------
-- 5. Automatically notify post authors about reactions
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_activity_reaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.notifications (
    recipient_id,
    actor_id,
    group_id,
    post_id,
    reaction_id,
    notification_type
  )
  SELECT
    p.author_id,
    NEW.user_id,
    NEW.group_id,
    NEW.post_id,
    NEW.id,
    'reaction'
  FROM public.activity_posts p
  WHERE p.id = NEW.post_id
    AND p.author_id <> NEW.user_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_activity_reaction_created
  ON public.activity_reactions;

CREATE TRIGGER on_activity_reaction_created
AFTER INSERT ON public.activity_reactions
FOR EACH ROW
EXECUTE FUNCTION public.notify_activity_reaction();


-- ------------------------------------------------------------
-- 6. Controlled notification read functions
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_notification_read(
  p_notification_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.notifications
  SET read_at = COALESCE(read_at, now())
  WHERE id = p_notification_id
    AND recipient_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.notifications
  SET read_at = now()
  WHERE recipient_id = auth.uid()
    AND read_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.mark_notification_read(uuid)
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.mark_all_notifications_read()
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read()
TO authenticated;


-- ------------------------------------------------------------
-- 7. Secure trigger functions
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION public.notify_activity_comment()
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.notify_activity_reaction()
FROM PUBLIC;
