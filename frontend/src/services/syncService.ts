import { getOfflineMeeting, getPendingUploads, markMeetingSynced } from '../lib/db';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../stores/authStore';

export const syncOfflineMeetings = async () => {
    const user = useAuthStore.getState().user;
    if (!user) return;

    const pendingUploads = await getPendingUploads();

    for (const upload of pendingUploads) {
        try {
            const filePath = `${user.id}/${upload.meetingId}/recording.webm`;

            const { error: uploadError } = await supabase.storage
                .from('meeting-recordings')
                .upload(filePath, upload.audioBlob, {
                    contentType: upload.audioBlob.type || 'audio/webm',
                    upsert: true
                });

            if (uploadError) throw uploadError;

            const { data: signedData } = await supabase.storage
                .from('meeting-recordings')
                .createSignedUrl(filePath, 3600 * 24 * 365);

            const [{ data: existing }, offlineRecord] = await Promise.all([
                supabase.from('meetings').select('metadata').eq('id', upload.meetingId).single(),
                getOfflineMeeting(upload.meetingId),
            ]);

            const transcript = offlineRecord?.transcript || existing?.metadata?.transcript || [];
            const wordCount = Array.isArray(transcript)
                ? transcript.reduce((acc: number, seg: any) => acc + String(seg.text || '').split(/\s+/).filter(Boolean).length, 0)
                : 0;

            const { error: updateError } = await supabase
                .from('meetings')
                .update({
                    status: transcript.length > 0 ? 'processing' : 'completed',
                    metadata: {
                        ...(existing?.metadata || {}),
                        audio_path: filePath,
                        audio_url: signedData?.signedUrl || '',
                        audio_size: upload.audioBlob.size,
                        audio_type: upload.audioBlob.type,
                        transcript,
                        word_count: wordCount,
                    }
                })
                .eq('id', upload.meetingId);

            if (updateError) throw updateError;

            // Trigger AI analysis if transcript exists
            if (Array.isArray(transcript) && transcript.length > 0) {
                const { data: { session } } = await supabase.auth.getSession();
                if (session?.access_token) {
                    const transcriptText = transcript.map((s: any) => `${s.speaker}: ${s.text}`).join('\n');
                    await fetch(`${import.meta.env.VITE_API_URL}/api/ai/analyze`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${session.access_token}`
                        },
                        body: JSON.stringify({ meetingId: upload.meetingId, transcript: transcriptText })
                    }).catch(() => {});
                }
            }

            await markMeetingSynced(upload.meetingId);
        } catch (error) {
            console.error(`Failed to sync meeting ${upload.meetingId}:`, error);
        }
    }
};
