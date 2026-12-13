import { Queue, Worker, Job, ConnectionOptions } from 'bullmq';
import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { bullConnectionOptions, isRedisReachable } from '../config/redis';
import { aiService } from '../services/ai.service';
import { exportService } from '../services/export.service';
import { supabaseAdmin } from '../lib/supabase';
import { logger } from '../lib/logger';

export interface AIAnalysisJob {
    meetingId: string;
    userId: string;
    transcript: string;
}

export interface ExportJob {
    meetingId: string;
    userId: string;
    options: any;
    email: string;
}

export interface EmailJob {
    to: string;
    subject: string;
    template: string;
    data: any;
}

const connection = bullConnectionOptions as unknown as ConnectionOptions;

let aiQueueInstance: Queue<AIAnalysisJob, any, string> | null = null;
let exportQueueInstance: Queue<ExportJob, any, string> | null = null;
let emailQueueInstance: Queue<EmailJob, any, string> | null = null;
let workersStarted = false;

export function getAIQueue() {
    if (!aiQueueInstance) {
        aiQueueInstance = new Queue<AIAnalysisJob, any, string>('ai-analysis', { connection });
    }
    return aiQueueInstance;
}

export function getExportQueue() {
    if (!exportQueueInstance) {
        exportQueueInstance = new Queue<ExportJob, any, string>('export', { connection });
    }
    return exportQueueInstance;
}

export function getEmailQueue() {
    if (!emailQueueInstance) {
        emailQueueInstance = new Queue<EmailJob, any, string>('email', { connection });
    }
    return emailQueueInstance;
}

async function sendEmail(jobData: EmailJob): Promise<void> {
    const { to, subject, template, data } = jobData;
    const html = renderEmailTemplate(template, data);

    if (process.env.RESEND_API_KEY) {
        const resend = new Resend(process.env.RESEND_API_KEY);
        await resend.emails.send({
            from: process.env.EMAIL_FROM || 'Smart Meeting Assistant <noreply@smartmeeting.app>',
            to,
            subject,
            html,
        });
        return;
    }

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: parseInt(process.env.SMTP_PORT || '587', 10),
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
        });
        await transporter.sendMail({
            from: process.env.EMAIL_FROM || process.env.SMTP_USER,
            to,
            subject,
            html,
        });
        return;
    }

    logger.info(`[Dev Email] To: ${to} | Subject: ${subject} | Template: ${template}`, data);
}

function renderEmailTemplate(template: string, data: Record<string, any>): string {
    if (template === 'ai-complete') {
        return `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Meeting Analysis Complete</h2>
                <p>Your meeting <strong>${data.title || 'Recording'}</strong> has been analyzed by AI.</p>
                <p><a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/meeting/${data.meetingId}">View Meeting Insights</a></p>
            </div>
        `;
    }
    if (template === 'export-ready') {
        return `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Your Export is Ready</h2>
                <p>File: <strong>${data.filename || 'meeting-export'}</strong></p>
                <p><a href="${data.downloadUrl}">Download Export</a></p>
            </div>
        `;
    }
    return `<p>${JSON.stringify(data)}</p>`;
}

/**
 * Starts BullMQ workers only when Redis is reachable.
 */
export async function startWorkersIfRedisAvailable(): Promise<boolean> {
    if (workersStarted) return true;
    const reachable = await isRedisReachable();
    if (!reachable) {
        logger.warn('[Queue] Redis unavailable — background workers skipped (inline fallback active).');
        return false;
    }

    workersStarted = true;

    new Worker<AIAnalysisJob>(
        'ai-analysis',
        async (job: Job<AIAnalysisJob>) => {
            const { meetingId, userId, transcript } = job.data;

            try {
                await job.updateProgress(10);
                const analysis = await aiService.analyzeMeeting(transcript);
                await job.updateProgress(60);

                const { data: existing } = await supabaseAdmin
                    .from('meetings')
                    .select('metadata, title')
                    .eq('id', meetingId)
                    .single();

                const existingMetadata = existing?.metadata || {};
                const actionItems = (analysis.actionItems || []).map((item, idx) => ({
                    id: `action-${Date.now()}-${idx}`,
                    description: item.description,
                    assignee: item.assignee,
                    due_date: item.dueDate,
                    priority: item.priority,
                    status: 'pending' as const,
                }));

                const { error } = await supabaseAdmin
                    .from('meetings')
                    .update({
                        metadata: {
                            ...existingMetadata,
                            ai_analysis: analysis,
                            action_items: existingMetadata.action_items?.length ? existingMetadata.action_items : actionItems,
                        },
                        status: 'completed',
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', meetingId)
                    .eq('user_id', userId);

                if (error) throw error;
                await job.updateProgress(100);

                // Lookup user email for notification
                const { data: profile } = await supabaseAdmin
                    .from('profiles')
                    .select('email')
                    .eq('id', userId)
                    .single();

                if (profile?.email) {
                    await getEmailQueue().add('ai-complete', {
                        to: profile.email,
                        subject: 'Meeting Analysis Complete',
                        template: 'ai-complete',
                        data: { meetingId, title: analysis.suggestedTitle || existing?.title },
                    });
                }

                return analysis;
            } catch (error) {
                const { data: existing } = await supabaseAdmin
                    .from('meetings')
                    .select('metadata')
                    .eq('id', meetingId)
                    .single();

                await supabaseAdmin
                    .from('meetings')
                    .update({
                        status: 'failed',
                        metadata: {
                            ...(existing?.metadata || {}),
                            ai_error: error instanceof Error ? error.message : 'Analysis failed',
                        },
                    })
                    .eq('id', meetingId);

                throw error;
            }
        },
        { connection }
    );

    new Worker<ExportJob>(
        'export',
        async (job: Job<ExportJob>) => {
            const { meetingId, userId, options, email } = job.data;

            await job.updateProgress(10);
            const result = await exportService.exportMeeting(meetingId, userId, options);
            await job.updateProgress(70);

            const filePath = `exports/${userId}/${meetingId}_${Date.now()}.${options.format}`;
            const { error: uploadError } = await supabaseAdmin.storage
                .from('exports')
                .upload(filePath, result.data, { contentType: result.contentType });

            if (uploadError) throw uploadError;

            const { data: signed } = await supabaseAdmin.storage
                .from('exports')
                .createSignedUrl(filePath, 3600 * 24);

            await job.updateProgress(90);

            await getEmailQueue().add('export-ready', {
                to: email,
                subject: 'Your Export is Ready',
                template: 'export-ready',
                data: {
                    downloadUrl: signed?.signedUrl || '',
                    filename: result.filename,
                    meetingId,
                },
            });

            await job.updateProgress(100);
            return { url: signed?.signedUrl || '' };
        },
        { connection }
    );

    new Worker<EmailJob>(
        'email',
        async (job: Job<EmailJob>) => {
            await sendEmail(job.data);
            return { sent: true };
        },
        { connection }
    );

    logger.info('[Queue] BullMQ workers started ✓');
    return true;
}

// Allow standalone worker execution via `npm run worker`
if (require.main === module) {
    startWorkersIfRedisAvailable().then((started) => {
        if (!started) {
            logger.error('Cannot start standalone worker: Redis is unreachable.');
            process.exit(1);
        }
    });
}
