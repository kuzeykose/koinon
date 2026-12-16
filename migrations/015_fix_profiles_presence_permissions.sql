-- Fix presence tracking permissions for the profiles table.
--
-- The presence provider reads every profile's status/last_seen while signed in,
-- and updates the current user's own status. PostgREST requires table-level
-- GRANTs in addition to RLS policies; without them queries fail with:
--   permission denied for table profiles (code 42501)
--
-- Run this in the Supabase SQL Editor if unknown users are always shown offline.

-- Ensure the presence columns exist (idempotent, mirrors migration 012).
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'offline';

CREATE INDEX IF NOT EXISTS idx_profiles_last_seen ON public.profiles(last_seen);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);

-- Table-level privileges for signed-in users.
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;

-- Ensure signed-in users can read all profiles (needed to list online users).
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'Public profiles are viewable by everyone'
  ) THEN
    CREATE POLICY "Public profiles are viewable by everyone"
      ON public.profiles FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'Users can update own profile'
  ) THEN
    CREATE POLICY "Users can update own profile"
      ON public.profiles FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;
END
$$;
