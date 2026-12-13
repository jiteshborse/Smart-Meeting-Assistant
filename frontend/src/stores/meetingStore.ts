import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import type { ActionItem, Meeting, MeetingMetadata, MeetingVisibility } from '../types/database';
import { useAuthStore } from './authStore';

interface CreateMeetingOptions {
    visibility?: MeetingVisibility;
    organization_id?: string | null;
    metadata?: Partial<MeetingMetadata>;
    status?: Meeting['status'];
}

interface UploadResult {
    signedUrl: string;
    path: string;
}

interface MeetingState {
    meetings: Meeting[];
    currentMeeting: Meeting | null;
    isLoading: boolean;
    fetchMeetings: () => Promise<void>;
    fetchMeetingById: (id: string) => Promise<Meeting | null>;
    createMeeting: (title: string, options?: CreateMeetingOptions) => Promise<Meeting | null>;
    updateMeeting: (id: string, data: Partial<Meeting>) => Promise<void>;
    deleteMeeting: (id: string) => Promise<void>;
    setCurrentMeeting: (meeting: Meeting | null) => void;
    uploadAudio: (meetingId: string, audioBlob: Blob, filename?: string) => Promise<UploadResult | null>;
    getAudioUrl: (meetingId: string, audioPath?: string) => Promise<string | null>;
    analyzeMeeting: (meetingId: string, transcript: string) => Promise<void>;
    transcribeAndAnalyzeAudio: (meetingId: string, audioPath: string, mimeType: string) => Promise<void>;
    updateActionItems: (meetingId: string, actionItems: ActionItem[]) => Promise<void>;
    updateTranscript: (meetingId: string, transcript: any[]) => Promise<void>;
    sendAIChat: (meetingId: string, message: string, history: { role: 'user' | 'assistant'; content: string }[]) => Promise<string>;
    linkToCalendarEvent: (meetingId: string, calendarEventId: string, meetLink?: string) => Promise<void>;
}

export const useMeetingStore = create<MeetingState>((set, get) => ({
    meetings: [],
    currentMeeting: null,
    isLoading: false,

    fetchMeetings: async () => {
        const user = useAuthStore.getState().user;
        if (!user) return;

        set({ isLoading: true });
        try {
            const { data, error } = await supabase
                .from('meetings')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) throw error;
            set({ meetings: data || [] });
        } catch (error) {
            console.error('Error fetching meetings:', error);
        } finally {
            set({ isLoading: false });
        }
    },

    fetchMeetingById: async (id: string) => {
        set({ isLoading: true });
        try {
            const { data, error } = await supabase
                .from('meetings')
                .select('*')
                .eq('id', id)
                .single();

            if (error) throw error;

            set((state) => {
                const exists = state.meetings.some((m) => m.id === id);
                return {
                    currentMeeting: data,
                    meetings: exists
                        ? state.meetings.map((m) => (m.id === id ? data : m))
                        : [data, ...state.meetings],
                };
            });
            return data;
        } catch (error) {
            console.error('Error fetching meeting:', error);
            return null;
        } finally {
            set({ isLoading: false });
        }
    },

    createMeeting: async (title: string, options?: CreateMeetingOptions) => {
        const user = useAuthStore.getState().user;
        if (!user) return null;

        set({ isLoading: true });
        try {
            const { data, error } = await supabase
                .from('meetings')
                .insert([
                    {
                        user_id: user.id,
                        title,
                        status: options?.status || 'processing',
                        visibility: options?.visibility || 'private',
                        organization_id: options?.organization_id || null,
                        metadata: options?.metadata || {},
                    }
                ])
                .select()
                .single();

            if (error) throw error;

            set((state) => ({
                meetings: [data, ...state.meetings]
            }));

            return data;
        } catch (error) {
            console.error('Error creating meeting:', error);
            return null;
        } finally {
            set({ isLoading: false });
        }
    },

    updateMeeting: async (id: string, data: Partial<Meeting>) => {
        set({ isLoading: true });
        try {
            const payload = { ...data };

            // Merge metadata safely with latest state/DB to prevent overwriting keys like audio_path
            if (data.metadata) {
                const existing = get().meetings.find((m) => m.id === id)?.metadata ||
                    get().currentMeeting?.metadata ||
                    {};
                payload.metadata = {
                    ...existing,
                    ...data.metadata,
                };
            }

            const { error } = await supabase
                .from('meetings')
                .update(payload)
                .eq('id', id);

            if (error) throw error;

            set((state) => ({
                meetings: state.meetings.map((m) =>
                    m.id === id ? { ...m, ...payload } : m
                ),
                currentMeeting: state.currentMeeting?.id === id
                    ? { ...state.currentMeeting, ...payload }
                    : state.currentMeeting
            }));
        } catch (error) {
            console.error('Error updating meeting:', error);
            throw error;
        } finally {
            set({ isLoading: false });
        }
    },

    uploadAudio: async (meetingId: string, audioBlob: Blob, filename?: string): Promise<UploadResult | null> => {
        const user = useAuthStore.getState().user;
        if (!user) return null;

        try {
            const ext = filename?.split('.').pop() || (audioBlob.type.includes('mp4') ? 'm4a' : 'webm');
            const filePath = `${user.id}/${meetingId}/recording.${ext}`;

            const { error: uploadError } = await supabase.storage
                .from('meeting-recordings')
                .upload(filePath, audioBlob, {
                    contentType: audioBlob.type || 'audio/webm',
                    cacheControl: '3600',
                    upsert: true
                });

            if (uploadError) throw uploadError;

            const { data, error: urlError } = await supabase.storage
                .from('meeting-recordings')
                .createSignedUrl(filePath, 3600 * 24 * 365);

            if (urlError) throw urlError;

            const { data: existing } = await supabase
                .from('meetings')
                .select('metadata')
                .eq('id', meetingId)
                .single();

            const mergedMetadata = {
                ...(existing?.metadata || {}),
                audio_path: filePath,
                audio_url: data.signedUrl,
                audio_size: audioBlob.size,
                audio_type: audioBlob.type || 'audio/webm',
            };

            await supabase
                .from('meetings')
                .update({ metadata: mergedMetadata })
                .eq('id', meetingId);

            set((state) => ({
                meetings: state.meetings.map((m) =>
                    m.id === meetingId ? { ...m, metadata: mergedMetadata } : m
                ),
                currentMeeting: state.currentMeeting?.id === meetingId
                    ? { ...state.currentMeeting, metadata: mergedMetadata }
                    : state.currentMeeting
            }));

            return { signedUrl: data.signedUrl, path: filePath };
        } catch (error) {
            console.error('Error uploading audio:', error);
            return null;
        }
    },

    getAudioUrl: async (meetingId: string, audioPath?: string): Promise<string | null> => {
        const user = useAuthStore.getState().user;
        const meeting = get().currentMeeting || get().meetings.find((m) => m.id === meetingId);
        const ownerId = meeting?.user_id || user?.id;
        const filePath = audioPath || meeting?.metadata?.audio_path || (ownerId ? `${ownerId}/${meetingId}/recording.webm` : null);
        if (!filePath) return null;

        const { data, error } = await supabase.storage
            .from('meeting-recordings')
            .createSignedUrl(filePath, 3600);

        if (error) {
            return meeting?.metadata?.audio_url || null;
        }

        return data.signedUrl;
    },

    analyzeMeeting: async (meetingId: string, transcript: string) => {
        set({ isLoading: true });
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error('No active session');

            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/ai/analyze`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session.access_token}`
                },
                body: JSON.stringify({ meetingId, transcript })
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.error || error.message || 'Analysis failed');
            }

            await get().fetchMeetingById(meetingId);
        } catch (error) {
            console.error('Error analyzing meeting:', error);
            throw error;
        } finally {
            set({ isLoading: false });
        }
    },

    transcribeAndAnalyzeAudio: async (meetingId: string, audioPath: string, mimeType: string) => {
        set({ isLoading: true });
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error('No active session');

            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/ai/transcribe`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session.access_token}`
                },
                body: JSON.stringify({ meetingId, audioPath, mimeType })
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.error || error.details || 'Audio transcription failed');
            }

            await get().fetchMeetingById(meetingId);
        } catch (error) {
            console.error('Error transcribing audio:', error);
            throw error;
        } finally {
            set({ isLoading: false });
        }
    },

    updateActionItems: async (meetingId: string, actionItems: ActionItem[]) => {
        const meeting = get().currentMeeting?.id === meetingId
            ? get().currentMeeting
            : get().meetings.find((m) => m.id === meetingId);

        const mergedMetadata = {
            ...(meeting?.metadata || {}),
            action_items: actionItems,
        };

        const { error } = await supabase
            .from('meetings')
            .update({ metadata: mergedMetadata })
            .eq('id', meetingId);

        if (error) throw error;

        set((state) => ({
            meetings: state.meetings.map((m) =>
                m.id === meetingId ? { ...m, metadata: mergedMetadata } : m
            ),
            currentMeeting: state.currentMeeting?.id === meetingId
                ? { ...state.currentMeeting, metadata: mergedMetadata }
                : state.currentMeeting
        }));
    },

    updateTranscript: async (meetingId: string, transcript: any[]) => {
        const meeting = get().currentMeeting?.id === meetingId
            ? get().currentMeeting
            : get().meetings.find((m) => m.id === meetingId);

        const wordCount = transcript.reduce(
            (acc, seg) => acc + String(seg.text || '').trim().split(/\s+/).filter(Boolean).length,
            0
        );

        const mergedMetadata = {
            ...(meeting?.metadata || {}),
            transcript,
            word_count: wordCount,
        };

        const { error } = await supabase
            .from('meetings')
            .update({ metadata: mergedMetadata })
            .eq('id', meetingId);

        if (error) throw error;

        set((state) => ({
            meetings: state.meetings.map((m) =>
                m.id === meetingId ? { ...m, metadata: mergedMetadata } : m
            ),
            currentMeeting: state.currentMeeting?.id === meetingId
                ? { ...state.currentMeeting, metadata: mergedMetadata }
                : state.currentMeeting
        }));
    },

    sendAIChat: async (meetingId: string, message: string, history) => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('No active session');

        const response = await fetch(`${import.meta.env.VITE_API_URL}/api/ai/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${session.access_token}`
            },
            body: JSON.stringify({ meetingId, message, history })
        });

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to get AI response');
        }

        const data = await response.json();
        return data.reply;
    },

    linkToCalendarEvent: async (meetingId: string, calendarEventId: string, meetLink?: string) => {
        try {
            const { data: existing } = await supabase
                .from('meetings')
                .select('metadata')
                .eq('id', meetingId)
                .single();

            const mergedMetadata = {
                ...(existing?.metadata || {}),
                calendar_event_id: calendarEventId,
                calendar_meet_link: meetLink,
                calendar_synced: true
            };

            const { error } = await supabase
                .from('meetings')
                .update({ metadata: mergedMetadata })
                .eq('id', meetingId);

            if (error) throw error;

            set((state) => ({
                meetings: state.meetings.map(m =>
                    m.id === meetingId ? { ...m, metadata: mergedMetadata } : m
                ),
                currentMeeting: state.currentMeeting?.id === meetingId
                    ? { ...state.currentMeeting, metadata: mergedMetadata }
                    : state.currentMeeting
            }));
        } catch (error) {
            console.error('Error linking meeting to calendar:', error);
        }
    },

    deleteMeeting: async (id: string) => {
        const user = useAuthStore.getState().user;
        if (!user) return;

        set({ isLoading: true });
        try {
            const meeting = get().meetings.find((m) => m.id === id);
            const filePath = meeting?.metadata?.audio_path || `${user.id}/${id}/recording.webm`;
            const { error: storageError } = await supabase.storage
                .from('meeting-recordings')
                .remove([filePath]);

            if (storageError) {
                console.warn('Error deleting audio file (continuing to DB delete):', storageError);
            }

            const { error } = await supabase
                .from('meetings')
                .delete()
                .eq('id', id);

            if (error) throw error;

            set((state) => ({
                meetings: state.meetings.filter((m) => m.id !== id),
                currentMeeting: state.currentMeeting?.id === id ? null : state.currentMeeting
            }));
        } catch (error) {
            console.error('Error deleting meeting:', error);
            throw error;
        } finally {
            set({ isLoading: false });
        }
    },

    setCurrentMeeting: (meeting) => set({ currentMeeting: meeting })
}));
