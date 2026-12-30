
-- Public invitation preview.
-- The invitation UUID acts as an unguessable invitation token.
-- Only pending, unexpired invitations are returned.

CREATE OR REPLACE FUNCTION public.preview_group_invitation(
  p_invitation_id uuid
)
RETURNS TABLE (
  group_name text,
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    g.name,
    i.expires_at
  FROM public.group_invitations i
  JOIN public.activity_groups g
    ON g.id = i.group_id
  WHERE i.id = p_invitation_id
    AND i.status = 'pending'
    AND i.expires_at > now()
  LIMIT 1;
$$;

REVOKE ALL
  ON FUNCTION public.preview_group_invitation(uuid)
  FROM PUBLIC;

GRANT EXECUTE
  ON FUNCTION public.preview_group_invitation(uuid)
  TO anon, authenticated;
