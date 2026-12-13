-- ============================================================
-- Smart Meeting Assistant: Schema Alignment & Feature Migration
-- Run this in Supabase SQL Editor (idempotent)
-- ============================================================

-- 1. Align meetings status check constraint & updated_at trigger
DO $$
BEGIN
    ALTER TABLE public.meetings DROP CONSTRAINT IF EXISTS meetings_status_check;
    ALTER TABLE public.meetings
        ADD CONSTRAINT meetings_status_check
        CHECK (status IN ('scheduled', 'recording', 'pending', 'processing', 'completed', 'failed'));
EXCEPTION WHEN undefined_table THEN
    NULL;
END $$;

-- 2. Align action_items table (priority, status values, INSERT & DELETE RLS)
ALTER TABLE public.action_items
    ADD COLUMN IF NOT EXISTS priority text DEFAULT 'medium';

DO $$
BEGIN
    ALTER TABLE public.action_items DROP CONSTRAINT IF EXISTS action_items_status_check;
    ALTER TABLE public.action_items
        ADD CONSTRAINT action_items_status_check
        CHECK (status IN ('pending', 'in-progress', 'in_progress', 'completed'));

    ALTER TABLE public.action_items DROP CONSTRAINT IF EXISTS action_items_priority_check;
    ALTER TABLE public.action_items
        ADD CONSTRAINT action_items_priority_check
        CHECK (priority IN ('high', 'medium', 'low'));
EXCEPTION WHEN undefined_table THEN
    NULL;
END $$;

DROP POLICY IF EXISTS "Users can insert action items for their meetings." ON public.action_items;
CREATE POLICY "Users can insert action items for their meetings." ON public.action_items
    FOR INSERT WITH CHECK (
        EXISTS (SELECT 1 FROM public.meetings WHERE id = action_items.meeting_id AND user_id = auth.uid())
    );

DROP POLICY IF EXISTS "Users can delete action items of their meetings." ON public.action_items;
CREATE POLICY "Users can delete action items of their meetings." ON public.action_items
    FOR DELETE USING (
        EXISTS (SELECT 1 FROM public.meetings WHERE id = action_items.meeting_id AND user_id = auth.uid())
    );

-- 3. Align calendar_connections with backend calendar.service.ts
ALTER TABLE public.calendar_connections
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google',
    ADD COLUMN IF NOT EXISTS email text,
    ADD COLUMN IF NOT EXISTS expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Backfill expires_at from token_expiry if present
UPDATE public.calendar_connections
SET expires_at = token_expiry
WHERE expires_at IS NULL AND token_expiry IS NOT NULL;

-- Ensure token_expiry can also be nullable when backend writes expires_at
ALTER TABLE public.calendar_connections
    ALTER COLUMN token_expiry DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'calendar_connections_user_id_provider_key'
    ) THEN
        ALTER TABLE public.calendar_connections
            ADD CONSTRAINT calendar_connections_user_id_provider_key UNIQUE (user_id, provider);
    END IF;
EXCEPTION WHEN duplicate_table THEN
    NULL;
END $$;

-- 4. Align calendar_events with backend calendar.service.ts
ALTER TABLE public.calendar_events
    ADD COLUMN IF NOT EXISTS calendar_event_id text,
    ADD COLUMN IF NOT EXISTS raw_data jsonb;

ALTER TABLE public.calendar_events
    ALTER COLUMN google_event_id DROP NOT NULL;

-- 5. Align invitations with backend invitation.service.ts
ALTER TABLE public.invitations
    ADD COLUMN IF NOT EXISTS accepted_at timestamptz;

UPDATE public.invitations
SET accepted_at = created_at
WHERE accepted = true AND accepted_at IS NULL;

-- 6. Extend profiles with notification & UI preferences
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{"aiAnalysis": true, "calendarReminders": true, "mentions": true, "weeklyDigest": false}'::jsonb,
    ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{"defaultLanguage": "en-US", "theme": "system"}'::jsonb;

-- 7. Ensure unique index on meeting_search for CONCURRENTLY refresh
CREATE UNIQUE INDEX IF NOT EXISTS meeting_search_id_unique_idx
    ON public.meeting_search(id);

-- 8. Helper trigger to auto-refresh search view safely (non-blocking if small)
CREATE OR REPLACE FUNCTION public.refresh_meeting_search()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY public.meeting_search;
EXCEPTION WHEN OTHERS THEN
    REFRESH MATERIALIZED VIEW public.meeting_search;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
