import { Router, Request, Response } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { cacheAside, cacheDel, CacheKeys } from '../lib/cache';

const router = Router();

/**
 * GET /api/meetings?page=1&limit=20&status=completed
 */
router.get('/', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
        const userId: string = user.id;

        const page   = Math.max(1, parseInt(req.query.page as string, 10) || 1);
        const limit  = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
        const status = req.query.status as string | undefined;
        const from   = (page - 1) * limit;
        const to     = from + limit - 1;

        const cacheKey = CacheKeys.meetings(userId, page) + (status ? `:${status}` : '');

        const result = await cacheAside(cacheKey, 60, async () => {
            let query = supabaseAdmin
                .from('meetings')
                .select('id, user_id, title, status, duration, created_at, metadata, visibility, shared_with, organization_id', { count: 'exact' })
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .range(from, to);

            if (status) query = query.eq('status', status);

            const { data, error, count } = await query;
            if (error) throw error;

            return {
                meetings: data,
                pagination: {
                    page,
                    limit,
                    total: count ?? 0,
                    totalPages: Math.ceil((count ?? 0) / limit),
                    hasNext: to < (count ?? 0) - 1,
                    hasPrev: page > 1,
                }
            };
        });

        return res.json(result);
    } catch (err: any) {
        console.error('GET /meetings error:', err);
        return res.status(500).json({ error: 'Failed to fetch meetings' });
    }
});

/**
 * GET /api/meetings/:id
 */
router.get('/:id', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
        const userId: string = user.id;

        const id = String(req.params.id);

        const meeting = await cacheAside(CacheKeys.meeting(id), 300, async () => {
            const { data, error } = await supabaseAdmin
                .from('meetings')
                .select('*')
                .eq('id', id)
                .single();
            if (error) throw error;
            return data;
        });

        if (!meeting) return res.status(404).json({ error: 'Meeting not found' });

        let isOrgMember = false;
        if (meeting.visibility === 'organization' && meeting.organization_id) {
            const { data: member } = await supabaseAdmin
                .from('organization_members')
                .select('id')
                .eq('organization_id', meeting.organization_id)
                .eq('user_id', userId)
                .single();
            isOrgMember = !!member;
        }

        const canAccess =
            meeting.user_id === userId ||
            meeting.visibility === 'public' ||
            isOrgMember ||
            (Array.isArray(meeting.shared_with) ? meeting.shared_with as string[] : []).includes(userId);

        if (!canAccess) return res.status(403).json({ error: 'Access denied' });

        return res.json(meeting);
    } catch (err: any) {
        console.error('GET /meetings/:id error:', err);
        return res.status(500).json({ error: 'Failed to fetch meeting' });
    }
});

/**
 * PATCH /api/meetings/:id
 */
router.patch('/:id', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
        const userId: string = user.id;

        const id = String(req.params.id);
        const updates = req.body;

        const { data, error } = await supabaseAdmin
            .from('meetings')
            .update({ ...updates, updated_at: new Date().toISOString() })
            .eq('id', id)
            .eq('user_id', userId)
            .select()
            .single();

        if (error) throw error;

        await cacheDel(CacheKeys.meeting(id), CacheKeys.meetings(userId, 1));

        return res.json(data);
    } catch (err: any) {
        console.error('PATCH /meetings/:id error:', err);
        return res.status(500).json({ error: 'Failed to update meeting' });
    }
});

/**
 * DELETE /api/meetings/:id
 */
router.delete('/:id', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !user) return res.status(401).json({ error: 'Unauthorized' });
        const userId: string = user.id;

        const id = String(req.params.id);

        const { error } = await supabaseAdmin
            .from('meetings')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);

        if (error) throw error;

        await cacheDel(CacheKeys.meeting(id), CacheKeys.meetings(userId, 1));

        return res.status(204).send();
    } catch (err: any) {
        console.error('DELETE /meetings/:id error:', err);
        return res.status(500).json({ error: 'Failed to delete meeting' });
    }
});

export default router;
