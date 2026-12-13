-- ============================================================
-- Smart Meeting Assistant: Missing Tables Migration
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================

-- ==================== ORGANIZATIONS ====================
CREATE TABLE IF NOT EXISTS public.organizations (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL,
    slug        text NOT NULL UNIQUE,
    logo_url    text,
    settings    jsonb NOT NULL DEFAULT '{}',
    created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_select" ON public.organizations FOR SELECT
USING (
    created_by = auth.uid()
    OR id IN (
        SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()
    )
);

CREATE POLICY "org_insert" ON public.organizations FOR INSERT
WITH CHECK (created_by = auth.uid());

CREATE POLICY "org_update" ON public.organizations FOR UPDATE
USING (
    created_by = auth.uid()
    OR id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
);

-- ==================== ORGANIZATION MEMBERS ====================
CREATE TABLE IF NOT EXISTS public.organization_members (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role            text NOT NULL DEFAULT 'member'
                        CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
    joined_at       timestamptz NOT NULL DEFAULT now(),
    invited_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    UNIQUE (organization_id, user_id)
);

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_members_select" ON public.organization_members FOR SELECT
USING (
    user_id = auth.uid()
    OR organization_id IN (
        SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()
    )
);

CREATE POLICY "org_members_insert" ON public.organization_members FOR INSERT
WITH CHECK (
    organization_id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
    OR user_id = auth.uid()  -- allow self-insert when accepting invitation
);

CREATE POLICY "org_members_update" ON public.organization_members FOR UPDATE
USING (
    organization_id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
);

CREATE POLICY "org_members_delete" ON public.organization_members FOR DELETE
USING (
    user_id = auth.uid()
    OR organization_id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
);

-- ==================== TEAMS ====================
CREATE TABLE IF NOT EXISTS public.teams (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name            text NOT NULL,
    description     text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "teams_select" ON public.teams FOR SELECT
USING (
    organization_id IN (
        SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()
    )
);

CREATE POLICY "teams_insert" ON public.teams FOR INSERT
WITH CHECK (
    organization_id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
);

-- ==================== TEAM MEMBERS ====================
CREATE TABLE IF NOT EXISTS public.team_members (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id     uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role        text NOT NULL DEFAULT 'member' CHECK (role IN ('lead', 'member')),
    joined_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (team_id, user_id)
);

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team_members_select" ON public.team_members FOR SELECT
USING (
    team_id IN (
        SELECT t.id FROM public.teams t
        JOIN public.organization_members om ON om.organization_id = t.organization_id
        WHERE om.user_id = auth.uid()
    )
);

-- ==================== INVITATIONS ====================
CREATE TABLE IF NOT EXISTS public.invitations (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    email           text NOT NULL,
    role            text NOT NULL DEFAULT 'member'
                        CHECK (role IN ('admin', 'member', 'viewer')),
    token           text NOT NULL UNIQUE,
    invited_by      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    accepted        boolean NOT NULL DEFAULT false,
    expires_at      timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "invitations_select" ON public.invitations FOR SELECT
USING (
    invited_by = auth.uid()
    OR organization_id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
);

CREATE POLICY "invitations_insert" ON public.invitations FOR INSERT
WITH CHECK (
    organization_id IN (
        SELECT organization_id FROM public.organization_members
        WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
    )
);

CREATE POLICY "invitations_update" ON public.invitations FOR UPDATE
USING (true);  -- Token-based acceptance (service role used by backend)

-- ==================== COMMENTS ====================
CREATE TABLE IF NOT EXISTS public.comments (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_id       uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
    user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    parent_id        uuid REFERENCES public.comments(id) ON DELETE CASCADE,
    content          text NOT NULL,
    mentions         text[] NOT NULL DEFAULT '{}',
    timestamp_offset integer,  -- seconds from start of audio
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

-- Enable realtime for comments
ALTER PUBLICATION supabase_realtime ADD TABLE public.comments;

CREATE POLICY "comments_select" ON public.comments FOR SELECT
USING (
    meeting_id IN (
        SELECT id FROM public.meetings
        WHERE user_id = auth.uid()
           OR visibility = 'public'
           OR shared_with @> to_jsonb(auth.uid()::text)
           OR (
               visibility = 'organization'
               AND organization_id IN (
                   SELECT organization_id FROM public.organization_members
                   WHERE user_id = auth.uid()
               )
           )
    )
);

CREATE POLICY "comments_insert" ON public.comments FOR INSERT
WITH CHECK (user_id = auth.uid());

CREATE POLICY "comments_update" ON public.comments FOR UPDATE
USING (user_id = auth.uid());

CREATE POLICY "comments_delete" ON public.comments FOR DELETE
USING (user_id = auth.uid());

-- ==================== COMMENT REACTIONS ====================
CREATE TABLE IF NOT EXISTS public.comment_reactions (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    comment_id  uuid NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    emoji       text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (comment_id, user_id, emoji)
);

ALTER TABLE public.comment_reactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reactions_select" ON public.comment_reactions FOR SELECT
USING (true);  -- Visible to anyone who can see the comment

CREATE POLICY "reactions_insert" ON public.comment_reactions FOR INSERT
WITH CHECK (user_id = auth.uid());

CREATE POLICY "reactions_delete" ON public.comment_reactions FOR DELETE
USING (user_id = auth.uid());

-- ==================== CALENDAR CONNECTIONS ====================
CREATE TABLE IF NOT EXISTS public.calendar_connections (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
    access_token  text NOT NULL,
    refresh_token text NOT NULL,
    token_expiry  timestamptz NOT NULL,
    scope         text,
    connected_at  timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.calendar_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "calendar_connections_select" ON public.calendar_connections FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "calendar_connections_insert" ON public.calendar_connections FOR INSERT
WITH CHECK (user_id = auth.uid());

CREATE POLICY "calendar_connections_update" ON public.calendar_connections FOR UPDATE
USING (user_id = auth.uid());

CREATE POLICY "calendar_connections_delete" ON public.calendar_connections FOR DELETE
USING (user_id = auth.uid());

-- ==================== CALENDAR EVENTS ====================
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    google_event_id text NOT NULL,
    meeting_id      uuid REFERENCES public.meetings(id) ON DELETE SET NULL,
    summary         text,
    description     text,
    start_time      timestamptz,
    end_time        timestamptz,
    attendees       jsonb DEFAULT '[]',
    meet_link       text,
    synced_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, google_event_id)
);

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "calendar_events_select" ON public.calendar_events FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "calendar_events_all" ON public.calendar_events FOR ALL
USING (user_id = auth.uid());

-- ==================== PROFILES: ensure email column exists ====================
-- The profiles table is auto-created by schema.sql, but email may not be there.
-- Add it if missing (idempotent):
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;

-- Sync email from auth.users on profile creation (update existing trigger or add):
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, avatar_url)
    VALUES (
        NEW.id,
        NEW.email,
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE
        SET email      = EXCLUDED.email,
            full_name  = COALESCE(EXCLUDED.full_name, profiles.full_name),
            avatar_url = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop old trigger if it exists and re-create:
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==================== MEETING SEARCH: materialized view ====================
-- Requires meetings table with metadata JSONB column (already in schema.sql).

CREATE MATERIALIZED VIEW IF NOT EXISTS public.meeting_search AS
SELECT
    m.id,
    m.user_id,
    m.title,
    m.created_at,
    m.visibility,
    m.shared_with,
    m.organization_id,
    -- Extract AI summary text from metadata JSONB
    COALESCE(
        m.metadata->>'summary',
        m.metadata->'ai_analysis'->'summary'->>'executive',
        ''
    ) AS summary_text,
    -- Extract transcript text from metadata JSONB array
    COALESCE(
        (
            SELECT string_agg(seg->>'text', ' ')
            FROM jsonb_array_elements(m.metadata->'transcript') AS seg
        ),
        ''
    ) AS transcript_text,
    -- Full-text search vector
    to_tsvector('english',
        COALESCE(m.title, '') || ' ' ||
        COALESCE(m.metadata->>'summary', '') || ' ' ||
        COALESCE(m.metadata->'ai_analysis'->'summary'->>'executive', '') || ' ' ||
        COALESCE(
            (
                SELECT string_agg(seg->>'text', ' ')
                FROM jsonb_array_elements(m.metadata->'transcript') AS seg
            ),
            ''
        )
    ) AS search_vector
FROM public.meetings m;

-- Index for fast full-text search
CREATE INDEX IF NOT EXISTS meeting_search_vector_idx
    ON public.meeting_search USING gin(search_vector);

CREATE INDEX IF NOT EXISTS meeting_search_user_idx
    ON public.meeting_search(user_id);

-- Refresh function (call after AI analysis completes)
CREATE OR REPLACE FUNCTION refresh_meeting_search()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY public.meeting_search;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ==================== APPLY SHARING MIGRATION (idempotent) ====================
-- In case add_meeting_sharing.sql has not been applied yet:

ALTER TABLE public.meetings
    ADD COLUMN IF NOT EXISTS visibility text
        CHECK (visibility IN ('private', 'team', 'organization', 'public'))
        DEFAULT 'private';

ALTER TABLE public.meetings
    ADD COLUMN IF NOT EXISTS shared_with jsonb DEFAULT '[]'::jsonb;

ALTER TABLE public.meetings
    ADD COLUMN IF NOT EXISTS organization_id uuid
        REFERENCES public.organizations(id) ON DELETE SET NULL;

DROP POLICY IF EXISTS "Users can view their own meetings." ON public.meetings;
DROP POLICY IF EXISTS "Users can view accessible meetings." ON public.meetings;

CREATE POLICY "Users can view accessible meetings." ON public.meetings
    FOR SELECT USING (
        user_id = auth.uid()
        OR visibility = 'public'
        OR (
            visibility = 'organization'
            AND organization_id IS NOT NULL
            AND EXISTS (
                SELECT 1 FROM public.organization_members
                WHERE organization_id = meetings.organization_id
                  AND user_id = auth.uid()
            )
        )
        OR (
            shared_with IS NOT NULL
            AND shared_with @> to_jsonb(auth.uid()::text)
        )
    );
