-- VisceralSwap Stage 1: private social foundations
-- Creates user profiles, private groups, memberships and invitations.
-- Does not modify billing profiles or health_measurements.

-- ------------------------------------------------------------
-- 1. User profiles
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Member'
    CHECK (char_length(display_name) BETWEEN 1 AND 60),
  avatar_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Create a profile automatically whenever a new Auth user is created.
CREATE OR REPLACE FUNCTION public.handle_new_social_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_display_name text;
BEGIN
  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Member'
  );

  INSERT INTO public.user_profiles (id, display_name)
  VALUES (NEW.id, left(v_display_name, 60))
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_social_profile
  ON auth.users;

CREATE TRIGGER on_auth_user_created_social_profile
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_social_user();

-- Backfill profiles for users who already exist.
INSERT INTO public.user_profiles (id, display_name)
SELECT
  u.id,
  left(
    COALESCE(
      NULLIF(trim(u.raw_user_meta_data ->> 'display_name'), ''),
      NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
      'Member'
    ),
    60
  )
FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;


-- ------------------------------------------------------------
-- 2. Private groups and memberships
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.activity_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
    CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  description text
    CHECK (description IS NULL OR char_length(description) <= 500),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_members (
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_members_user
  ON public.group_members (user_id, group_id);

ALTER TABLE public.activity_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

-- Security-definer helpers avoid recursive RLS checks when one
-- membership policy needs to check another membership row.
CREATE OR REPLACE FUNCTION public.is_group_member(
  p_group_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_admin(
  p_group_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = p_user_id
      AND gm.role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.users_share_group(
  p_user_a uuid,
  p_user_b uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members a
    JOIN public.group_members b
      ON b.group_id = a.group_id
    WHERE a.user_id = p_user_a
      AND b.user_id = p_user_b
  );
$$;

-- A newly created group automatically gets its creator as owner.
CREATE OR REPLACE FUNCTION public.add_group_creator_as_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.group_members (group_id, user_id, role)
  VALUES (NEW.id, NEW.created_by, 'owner')
  ON CONFLICT (group_id, user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_activity_group_created
  ON public.activity_groups;

CREATE TRIGGER on_activity_group_created
AFTER INSERT ON public.activity_groups
FOR EACH ROW
EXECUTE FUNCTION public.add_group_creator_as_owner();


-- ------------------------------------------------------------
-- 3. Group invitations
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.group_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL
    REFERENCES public.activity_groups(id) ON DELETE CASCADE,
  invited_email text NOT NULL
    CHECK (
      char_length(invited_email) BETWEEN 5 AND 254
      AND invited_email = lower(trim(invited_email))
    ),
  invited_by uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_group_invitations_email
  ON public.group_invitations (invited_email, status);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_group_invitation
  ON public.group_invitations (group_id, invited_email)
  WHERE status = 'pending';

ALTER TABLE public.group_invitations ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 4. Row-level security policies
-- ------------------------------------------------------------

-- Profiles: users can see themselves and people who share a group.
DROP POLICY IF EXISTS "Users can view relevant social profiles"
  ON public.user_profiles;

CREATE POLICY "Users can view relevant social profiles"
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR public.users_share_group(id, auth.uid())
  );

DROP POLICY IF EXISTS "Users can update own social profile"
  ON public.user_profiles;

CREATE POLICY "Users can update own social profile"
  ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());


-- Groups: only members can read a private group.
DROP POLICY IF EXISTS "Members can view their groups"
  ON public.activity_groups;

CREATE POLICY "Members can view their groups"
  ON public.activity_groups
  FOR SELECT
  TO authenticated
  USING (public.is_group_member(id, auth.uid()));

DROP POLICY IF EXISTS "Users can create their own groups"
  ON public.activity_groups;

CREATE POLICY "Users can create their own groups"
  ON public.activity_groups
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Group admins can update groups"
  ON public.activity_groups;

CREATE POLICY "Group admins can update groups"
  ON public.activity_groups
  FOR UPDATE
  TO authenticated
  USING (public.is_group_admin(id, auth.uid()))
  WITH CHECK (public.is_group_admin(id, auth.uid()));

DROP POLICY IF EXISTS "Group owners can delete groups"
  ON public.activity_groups;

CREATE POLICY "Group owners can delete groups"
  ON public.activity_groups
  FOR DELETE
  TO authenticated
  USING (created_by = auth.uid());


-- Members can see the membership list for their own groups.
-- Membership changes are handled by controlled database functions.
DROP POLICY IF EXISTS "Members can view group membership"
  ON public.group_members;

CREATE POLICY "Members can view group membership"
  ON public.group_members
  FOR SELECT
  TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));


-- Invitations: visible to the inviter, group admins, or the invited email.
DROP POLICY IF EXISTS "Users can view relevant group invitations"
  ON public.group_invitations;

CREATE POLICY "Users can view relevant group invitations"
  ON public.group_invitations
  FOR SELECT
  TO authenticated
  USING (
    invited_by = auth.uid()
    OR public.is_group_admin(group_id, auth.uid())
    OR invited_email = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Group admins can create invitations"
  ON public.group_invitations;

CREATE POLICY "Group admins can create invitations"
  ON public.group_invitations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    invited_by = auth.uid()
    AND public.is_group_admin(group_id, auth.uid())
  );

-- No direct UPDATE/DELETE policies for invitations or memberships.
-- Invitation acceptance is performed by the function below.


-- ------------------------------------------------------------
-- 5. Accept an invitation securely
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.accept_group_invitation(
  p_invitation_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_email text;
  v_group_id uuid;
BEGIN
  v_user_id := auth.uid();
  v_email := lower(COALESCE(auth.jwt() ->> 'email', ''));

  IF v_user_id IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'You must be signed in with a verified email address.';
  END IF;

  SELECT gi.group_id
  INTO v_group_id
  FROM public.group_invitations gi
  WHERE gi.id = p_invitation_id
    AND gi.invited_email = v_email
    AND gi.status = 'pending'
    AND gi.expires_at > now()
  FOR UPDATE;

  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'Invitation not found, expired, or not valid for this email address.';
  END IF;

  INSERT INTO public.group_members (group_id, user_id, role)
  VALUES (v_group_id, v_user_id, 'member')
  ON CONFLICT (group_id, user_id) DO NOTHING;

  UPDATE public.group_invitations
  SET status = 'accepted',
      accepted_at = now()
  WHERE id = p_invitation_id;

  RETURN v_group_id;
END;
$$;


-- ------------------------------------------------------------
-- 6. Grants
-- ------------------------------------------------------------

GRANT SELECT, UPDATE
  ON public.user_profiles
  TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.activity_groups
  TO authenticated;

GRANT SELECT
  ON public.group_members
  TO authenticated;

GRANT SELECT, INSERT
  ON public.group_invitations
  TO authenticated;

REVOKE ALL
  ON FUNCTION public.accept_group_invitation(uuid)
  FROM PUBLIC;

GRANT EXECUTE
  ON FUNCTION public.accept_group_invitation(uuid)
  TO authenticated;

-- Helper functions are only intended for use by RLS policies and
-- controlled database functions, not as a public information API.
REVOKE ALL
  ON FUNCTION public.is_group_member(uuid, uuid)
  FROM PUBLIC;

REVOKE ALL
  ON FUNCTION public.is_group_admin(uuid, uuid)
  FROM PUBLIC;

REVOKE ALL
  ON FUNCTION public.users_share_group(uuid, uuid)
  FROM PUBLIC;

GRANT EXECUTE
  ON FUNCTION public.is_group_member(uuid, uuid)
  TO authenticated;

GRANT EXECUTE
  ON FUNCTION public.is_group_admin(uuid, uuid)
  TO authenticated;

GRANT EXECUTE
  ON FUNCTION public.users_share_group(uuid, uuid)
  TO authenticated;