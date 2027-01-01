-- Personal food log.
-- food_entries was created in 001 without row level security; each user
-- must only be able to see and change their own entries.

ALTER TABLE public.food_entries
  ADD COLUMN IF NOT EXISTS food_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'photo'
    CHECK (source IN ('photo', 'barcode'));

ALTER TABLE public.food_entries
  ALTER COLUMN portion_grams DROP NOT NULL;

ALTER TABLE public.food_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.food_entries FROM anon;

DROP POLICY IF EXISTS "Users can view own food entries"
  ON public.food_entries;

CREATE POLICY "Users can view own food entries"
  ON public.food_entries
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own food entries"
  ON public.food_entries;

CREATE POLICY "Users can insert own food entries"
  ON public.food_entries
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own food entries"
  ON public.food_entries;

CREATE POLICY "Users can delete own food entries"
  ON public.food_entries
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, DELETE
  ON public.food_entries
  TO authenticated;
