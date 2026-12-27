CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Profiles / subscription tier mirror (synced by Stripe webhooks)
CREATE TABLE IF NOT EXISTS public.profiles (
  id                  uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier                text NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'basic', 'vip')),
  stripe_customer_id  text UNIQUE,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Shared anonymized Vision LLM cache (no user_id)
CREATE TABLE IF NOT EXISTS public.food_vision_cache (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exact_sha256      char(64) NOT NULL,
  phash_int64       bigint NOT NULL,
  is_liquid         boolean NOT NULL DEFAULT false,
  schema_version    smallint NOT NULL,
  prompt_hash       char(16) NOT NULL,
  model_id          text NOT NULL,
  payload           jsonb NOT NULL,
  confidence        real NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  hit_count         integer NOT NULL DEFAULT 1,
  last_hit_at       timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL DEFAULT (now() + interval '180 days'),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_vision_exact UNIQUE (exact_sha256, schema_version, prompt_hash)
);

CREATE INDEX IF NOT EXISTS idx_vision_cache_phash
  ON public.food_vision_cache (is_liquid, schema_version, phash_int64);

CREATE INDEX IF NOT EXISTS idx_vision_cache_expiry
  ON public.food_vision_cache (expires_at);

-- Normalized catalog for barcode / repeat / swap lookups
CREATE TABLE IF NOT EXISTS public.food_catalog_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode           text UNIQUE,
  slug              text NOT NULL UNIQUE,
  display_name      text NOT NULL,
  default_grams     numeric(6,1) NOT NULL DEFAULT 100,
  is_liquid         boolean NOT NULL DEFAULT false,
  nova_group        smallint CHECK (nova_group BETWEEN 1 AND 4),
  macros_per_100g   jsonb NOT NULL,
  source            text NOT NULL DEFAULT 'vision_promoted',
  verified          boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- User ledger entries
CREATE TABLE IF NOT EXISTS public.food_entries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cache_id          uuid REFERENCES public.food_vision_cache(id) ON DELETE SET NULL,
  catalog_id        uuid REFERENCES public.food_catalog_items(id) ON DELETE SET NULL,
  logged_at         timestamptz NOT NULL DEFAULT now(),
  portion_grams     numeric(6,1) NOT NULL,
  visceral_score    smallint NOT NULL CHECK (visceral_score BETWEEN 0 AND 100),
  scoring_version   smallint NOT NULL,
  ai_cost_micro_usd integer NOT NULL DEFAULT 0,
  raw_snapshot      jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_food_entries_user_time
  ON public.food_entries (user_id, logged_at DESC);

-- Server-enforced Vision scan quotas (Free: 3/wk, Basic: 60/mo, VIP: unlimited)
CREATE TABLE IF NOT EXISTS public.ai_scan_quotas (
  user_id           uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_kind       text NOT NULL DEFAULT 'weekly' CHECK (window_kind IN ('weekly', 'monthly')),
  window_start      timestamptz NOT NULL,
  window_end        timestamptz NOT NULL,
  vision_calls_used integer NOT NULL DEFAULT 0,
  vision_calls_cap  integer, -- NULL => unlimited (VIP)
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Atomic reserve-before-LLM RPC (prevents race conditions)
CREATE OR REPLACE FUNCTION public.consume_vision_quota(
  p_user_id uuid,
  p_tier text
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  window_end timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_now timestamptz := now();
  v_kind text;
  v_cap integer;
  v_end timestamptz;
  v_row public.ai_scan_quotas%ROWTYPE;
BEGIN
  IF p_tier = 'vip' THEN
    RETURN QUERY SELECT true, NULL::integer, (v_now + interval '30 days');
    RETURN;
  ELSIF p_tier = 'basic' THEN
    v_kind := 'monthly';
    v_cap := 60;
    v_end := date_trunc('month', v_now) + interval '1 month';
  ELSE
    v_kind := 'weekly';
    v_cap := 3;
    v_end := date_trunc('week', v_now) + interval '1 week';
  END IF;

  INSERT INTO public.ai_scan_quotas (user_id, window_kind, window_start, window_end, vision_calls_used, vision_calls_cap)
  VALUES (p_user_id, v_kind, v_now, v_end, 0, v_cap)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.ai_scan_quotas
  WHERE user_id = p_user_id
  FOR UPDATE;

  -- Reset expired window or tier-change window
  IF v_now >= v_row.window_end OR v_row.window_kind <> v_kind THEN
    UPDATE public.ai_scan_quotas
    SET window_kind = v_kind,
        window_start = v_now,
        window_end = v_end,
        vision_calls_used = 1,
        vision_calls_cap = v_cap,
        updated_at = v_now
    WHERE user_id = p_user_id;

    RETURN QUERY SELECT true, GREATEST(0, v_cap - 1), v_end;
    RETURN;
  END IF;

  IF v_row.vision_calls_used >= v_cap THEN
    RETURN QUERY SELECT false, 0, v_row.window_end;
    RETURN;
  END IF;

  UPDATE public.ai_scan_quotas
  SET vision_calls_used = vision_calls_used + 1,
      vision_calls_cap = v_cap,
      updated_at = v_now
  WHERE user_id = p_user_id;

  RETURN QUERY SELECT true, GREATEST(0, v_cap - (v_row.vision_calls_used + 1)), v_row.window_end;
END;
$$;

-- Refund helper ONLY on provider 5xx/network failure
CREATE OR REPLACE FUNCTION public.refund_vision_quota(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.ai_scan_quotas
  SET vision_calls_used = GREATEST(0, vision_calls_used - 1),
      updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;