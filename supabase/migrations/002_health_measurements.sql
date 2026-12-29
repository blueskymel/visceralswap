-- Personal health measurements.
-- Each user can access only their own records.

CREATE TABLE IF NOT EXISTS public.health_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  measured_on date NOT NULL DEFAULT CURRENT_DATE,
  weight_kg numeric(5,2) NOT NULL CHECK (weight_kg BETWEEN 20 AND 500),
  waist_cm numeric(5,1) NOT NULL CHECK (waist_cm BETWEEN 30 AND 250),
  height_cm numeric(5,1) NOT NULL CHECK (height_cm BETWEEN 80 AND 250),
  exercise_minutes integer NOT NULL DEFAULT 0
    CHECK (exercise_minutes BETWEEN 0 AND 1440),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_health_measurement_user_date
    UNIQUE (user_id, measured_on)
);

CREATE INDEX IF NOT EXISTS idx_health_measurements_user_date
  ON public.health_measurements (user_id, measured_on DESC);

ALTER TABLE public.health_measurements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own health measurements"
  ON public.health_measurements;

CREATE POLICY "Users can view own health measurements"
  ON public.health_measurements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own health measurements"
  ON public.health_measurements;

CREATE POLICY "Users can insert own health measurements"
  ON public.health_measurements
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own health measurements"
  ON public.health_measurements;

CREATE POLICY "Users can update own health measurements"
  ON public.health_measurements
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own health measurements"
  ON public.health_measurements;

CREATE POLICY "Users can delete own health measurements"
  ON public.health_measurements
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.health_measurements
  TO authenticated;