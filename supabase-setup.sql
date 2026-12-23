-- =========================================================
-- EL D5LA2 — Supabase Setup for Post Images & Push Tokens
-- Run this once inside Supabase Dashboard -> SQL Editor -> Run
-- =========================================================

-- 1) Add image_url column to posts table so images appear to ALL users
ALTER TABLE public.posts
ADD COLUMN IF NOT EXISTS image_url TEXT DEFAULT '';

-- 2) Add fcm_token column to leaderboard table for background Android push notifications
ALTER TABLE public.leaderboard
ADD COLUMN IF NOT EXISTS fcm_token TEXT DEFAULT '';

-- 3) Ensure public read/write policies on posts (if RLS is enabled)
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts_public_select') THEN
    CREATE POLICY posts_public_select ON public.posts FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts_public_insert') THEN
    CREATE POLICY posts_public_insert ON public.posts FOR INSERT WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts_public_update') THEN
    CREATE POLICY posts_public_update ON public.posts FOR UPDATE USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts_public_delete') THEN
    CREATE POLICY posts_public_delete ON public.posts FOR DELETE USING (true);
  END IF;
END $$;
