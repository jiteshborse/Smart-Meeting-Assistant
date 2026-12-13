import { Router, Request, Response } from 'express';
import { aiService } from '../services/ai.service';
import { supabaseAdmin } from '../lib/supabase';
import { cacheDel, CacheKeys } from '../lib/cache';

const router = Router();

async function authenticateRequest(req: Request) {
    const authHeader = req.headers.authorization;
    if (!authHeader) return null;
    const token = authHeader.split(' ')[1];
    if (!token) return null;
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user) return null;
    return user;
}

// Analyze meeting transcript
router.post('/analyze', async (req: Request, res: Response) => {
    try {
        const { transcript, meetingId } = req.body;

        if (!transcript || typeof transcript !== 'string' || transcript.trim().length < 15) {
            return res.status(400).json({
                error: 'Transcript too short for analysis (minimum 15 characters)'
            });
        }

        const user = await authenticateRequest(req);
        if (!user) return res.status(401).json({ error: 'Unauthorized' });

        const analysis = await aiService.analyzeMeeting(transcript);

        if (meetingId) {
            const { data: existingMeeting } = await supabaseAdmin
                .from('meetings')
                .select('metadata, title')
                .eq('id', meetingId)
                .eq('user_id', user.id)
                .single();

            const existingMetadata = existingMeeting?.metadata || {};
            const mappedActionItems = (analysis.actionItems || []).map((item, idx) => ({
                id: `action-${Date.now()}-${idx}`,
                description: item.description,
                assignee: item.assignee,
                due_date: item.dueDate,
                priority: item.priority,
                status: 'pending' as const,
            }));

            await supabaseAdmin
                .from('meetings')
                .update({
                    status: 'completed',
                    updated_at: new Date().toISOString(),
                    metadata: {
                        ...existingMetadata,
                        ai_analysis: analysis,
                        action_items: existingMetadata.action_items?.length
                            ? existingMetadata.action_items
                            : mappedActionItems,
                    }
                })
                .eq('id', meetingId)
                .eq('user_id', user.id);

            await cacheDel(CacheKeys.meeting(meetingId), CacheKeys.meetings(user.id, 1));
        }

        return res.json(analysis);
    } catch (error) {
        console.error('AI analysis error:', error);
        return res.status(500).json({
            error: 'Failed to analyze meeting',
            details: error instanceof Error ? error.message : 'Unknown error'
        });
    }
});

// Transcribe and analyze an uploaded audio file stored in Supabase Storage
router.post('/transcribe', async (req: Request, res: Response) => {
    try {
        const user = await authenticateRequest(req);
        if (!user) return res.status(401).json({ error: 'Unauthorized' });

        const { meetingId, audioPath, mimeType } = req.body;
        if (!meetingId || !audioPath) {
            return res.status(400).json({ error: 'meetingId and audioPath are required' });
        }

        // Verify ownership
        const { data: meeting, error: fetchError } = await supabaseAdmin
            .from('meetings')
            .select('metadata, title')
            .eq('id', meetingId)
            .eq('user_id', user.id)
            .single();

        if (fetchError || !meeting) {
            return res.status(404).json({ error: 'Meeting not found' });
        }

        // Download audio from Supabase Storage
        const { data: fileBlob, error: downloadError } = await supabaseAdmin.storage
            .from('meeting-recordings')
            .download(audioPath);

        if (downloadError || !fileBlob) {
            return res.status(400).json({ error: 'Could not download audio file from storage' });
        }

        const buffer = Buffer.from(await fileBlob.arrayBuffer());
        const { segments, analysis } = await aiService.transcribeAndAnalyzeAudio(
            buffer,
            mimeType || fileBlob.type || 'audio/webm'
        );

        const baseTime = Date.now();
        const formattedTranscript = segments.map((seg, idx) => ({
            id: `seg-${baseTime}-${idx}`,
            speaker: seg.speaker || 'Speaker 1',
            text: seg.text,
            timestamp: baseTime + Math.round((seg.timestampOffset || 0) * 1000),
            timestampOffset: seg.timestampOffset || 0,
            isFinal: true,
        }));

        const mappedActionItems = (analysis.actionItems || []).map((item, idx) => ({
            id: `action-${baseTime}-${idx}`,
            description: item.description,
            assignee: item.assignee,
            due_date: item.dueDate,
            priority: item.priority,
            status: 'pending' as const,
        }));

        const wordCount = formattedTranscript.reduce(
            (acc, seg) => acc + seg.text.trim().split(/\s+/).filter(Boolean).length,
            0
        );

        const existingMetadata = meeting.metadata || {};
        await supabaseAdmin
            .from('meetings')
            .update({
                status: 'completed',
                updated_at: new Date().toISOString(),
                metadata: {
                    ...existingMetadata,
                    transcript: formattedTranscript,
                    word_count: wordCount,
                    transcription_status: 'completed',
                    ai_analysis: analysis,
                    action_items: mappedActionItems,
                },
            })
            .eq('id', meetingId)
            .eq('user_id', user.id);

        await cacheDel(CacheKeys.meeting(meetingId), CacheKeys.meetings(user.id, 1));

        return res.json({ transcript: formattedTranscript, analysis });
    } catch (error) {
        console.error('Audio transcription error:', error);
        return res.status(500).json({
            error: 'Failed to transcribe and analyze audio',
            details: error instanceof Error ? error.message : 'Unknown error'
        });
    }
});

// Conversational Q&A over a meeting
router.post('/chat', async (req: Request, res: Response) => {
    try {
        const user = await authenticateRequest(req);
        if (!user) return res.status(401).json({ error: 'Unauthorized' });

        const { meetingId, message, history } = req.body;
        if (!meetingId || !message || typeof message !== 'string') {
            return res.status(400).json({ error: 'meetingId and message are required' });
        }

        const { data: meeting, error } = await supabaseAdmin
            .from('meetings')
            .select('*')
            .eq('id', meetingId)
            .single();

        if (error || !meeting) {
            return res.status(404).json({ error: 'Meeting not found' });
        }

        // Access check
        let isOrgMember = false;
        if (meeting.visibility === 'organization' && meeting.organization_id) {
            const { data: member } = await supabaseAdmin
                .from('organization_members')
                .select('id')
                .eq('organization_id', meeting.organization_id)
                .eq('user_id', user.id)
                .single();
            isOrgMember = !!member;
        }

        const canAccess =
            meeting.user_id === user.id ||
            meeting.visibility === 'public' ||
            isOrgMember ||
            (Array.isArray(meeting.shared_with) && meeting.shared_with.includes(user.id));

        if (!canAccess) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const transcriptText = Array.isArray(meeting.metadata?.transcript)
            ? meeting.metadata.transcript.map((s: any) => `[${s.speaker || 'Speaker'}]: ${s.text}`).join('\n')
            : '';

        const reply = await aiService.chatWithMeeting({
            title: meeting.title,
            transcript: transcriptText,
            summary: meeting.metadata?.ai_analysis?.summary || null,
            actionItems: meeting.metadata?.action_items || meeting.metadata?.ai_analysis?.actionItems || [],
            message,
            history,
        });

        return res.json({ reply });
    } catch (error) {
        console.error('AI chat error:', error);
        return res.status(500).json({ error: 'Failed to generate AI response' });
    }
});

// Quick summary endpoint
router.post('/summarize', async (req: Request, res: Response) => {
    try {
        const { transcript } = req.body;

        if (!transcript) {
            return res.status(400).json({ error: 'Transcript required' });
        }

        const summary = await aiService.generateQuickSummary(transcript);
        return res.json({ summary });
    } catch (error) {
        return res.status(500).json({ error: 'Failed to generate summary' });
    }
});

export default router;
