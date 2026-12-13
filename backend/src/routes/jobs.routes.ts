import { Router, Request, Response } from 'express';
import { getAIQueue } from '../queues/meeting.queue';
import { isRedisReachable } from '../config/redis';
import { aiService } from '../services/ai.service';
import { supabaseAdmin } from '../lib/supabase';

const router = Router();

// In-memory tracking for inline fallback jobs when Redis is unavailable
const inlineJobs = new Map<string, {
    id: string;
    state: 'waiting' | 'active' | 'completed' | 'failed';
    progress: number;
    result?: any;
    failedReason?: string;
}>();

// Queue (or run inline if Redis is offline) AI analysis
router.post('/meetings/:meetingId/analyze', async (req: Request, res: Response) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const token = authHeader.split(' ')[1];
        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);

        if (userError || !user) {
            return res.status(401).json({ error: 'Invalid token' });
        }

        const meetingId = String(req.params.meetingId);

        const { data: meeting, error } = await supabaseAdmin
            .from('meetings')
            .select('metadata')
            .eq('id', meetingId)
            .eq('user_id', user.id)
            .single();

        if (error || !meeting) {
            return res.status(404).json({ error: 'Meeting not found' });
        }

        const transcript = Array.isArray(meeting.metadata?.transcript)
            ? meeting.metadata.transcript
                .map((seg: any) => `[${seg.speaker || 'Speaker'}]: ${seg.text}`)
                .join('\n')
            : typeof meeting.metadata?.transcript === 'string'
                ? meeting.metadata.transcript
                : '';

        if (!transcript || transcript.trim().length < 10) {
            return res.status(400).json({ error: 'No transcript found or transcript too short' });
        }

        await supabaseAdmin
            .from('meetings')
            .update({ status: 'processing', updated_at: new Date().toISOString() })
            .eq('id', meetingId);

        const redisOk = await isRedisReachable();

        if (redisOk) {
            const job = await getAIQueue().add('analyze', {
                meetingId,
                userId: user.id,
                transcript,
            });

            return res.json({
                jobId: job.id,
                status: 'queued',
                mode: 'queue',
            });
        }

        // Inline fallback when Redis is not running
        const jobId = `inline-${meetingId}-${Date.now()}`;
        inlineJobs.set(jobId, { id: jobId, state: 'active', progress: 25 });

        // Execute asynchronously so HTTP returns immediately with jobId
        (async () => {
            try {
                const analysis = await aiService.analyzeMeeting(transcript);
                inlineJobs.set(jobId, { id: jobId, state: 'active', progress: 80 });

                const { data: latest } = await supabaseAdmin
                    .from('meetings')
                    .select('metadata')
                    .eq('id', meetingId)
                    .single();

                const existingMetadata = latest?.metadata || {};
                const actionItems = (analysis.actionItems || []).map((item, idx) => ({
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
                            action_items: existingMetadata.action_items?.length ? existingMetadata.action_items : actionItems,
                        },
                    })
                    .eq('id', meetingId)
                    .eq('user_id', user.id);

                inlineJobs.set(jobId, { id: jobId, state: 'completed', progress: 100, result: analysis });
            } catch (err: any) {
                const { data: latest } = await supabaseAdmin
                    .from('meetings')
                    .select('metadata')
                    .eq('id', meetingId)
                    .single();

                await supabaseAdmin
                    .from('meetings')
                    .update({
                        status: 'failed',
                        metadata: {
                            ...(latest?.metadata || {}),
                            ai_error: err?.message || 'AI analysis failed',
                        },
                    })
                    .eq('id', meetingId);

                inlineJobs.set(jobId, {
                    id: jobId,
                    state: 'failed',
                    progress: 0,
                    failedReason: err?.message || 'AI analysis failed',
                });
            }
        })();

        return res.json({
            jobId,
            status: 'queued',
            mode: 'inline',
        });
    } catch (error) {
        console.error('Error queuing analysis:', error);
        return res.status(500).json({ error: 'Failed to queue analysis' });
    }
});

// Get job status
router.get('/:jobId', async (req: Request, res: Response) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const jobId = String(req.params.jobId);

        if (inlineJobs.has(jobId)) {
            return res.json(inlineJobs.get(jobId));
        }

        const redisOk = await isRedisReachable();
        if (!redisOk) {
            return res.status(404).json({ error: 'Job not found' });
        }

        const job = await getAIQueue().getJob(jobId);
        if (!job) {
            return res.status(404).json({ error: 'Job not found' });
        }

        const state = await job.getState();
        const progress = job.progress;

        return res.json({
            id: job.id,
            state,
            progress,
            data: job.data,
            result: job.returnvalue,
            failedReason: job.failedReason,
        });
    } catch (error) {
        console.error('Error getting job status:', error);
        return res.status(500).json({ error: 'Failed to get job status' });
    }
});

export default router;
