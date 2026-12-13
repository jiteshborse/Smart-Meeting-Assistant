import { Router, Request, Response } from 'express';
import { exportService } from '../services/export.service';
import { supabaseAdmin } from '../lib/supabase';

const router = Router();

router.post('/meetings/:meetingId/export', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        const meetingId = String(req.params.meetingId);
        const options = req.body;

        const result = await exportService.exportMeeting(meetingId, user.id, options);

        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
        return res.send(result.data);
    } catch (error: any) {
        if (error?.message === 'Meeting not found') {
            return res.status(404).json({ error: 'Meeting not found' });
        }
        if (error?.message === 'Access denied') {
            return res.status(403).json({ error: 'Access denied' });
        }
        console.error('Error exporting meeting:', error);
        return res.status(500).json({ error: 'Export failed' });
    }
});

// GDPR: Export all user data
router.get('/user/export', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        const [meetings, profile, calendarConnections] = await Promise.all([
            supabaseAdmin.from('meetings').select('*').eq('user_id', user.id),
            supabaseAdmin.from('profiles').select('*').eq('id', user.id).single(),
            supabaseAdmin.from('calendar_connections').select('id, provider, email, connected_at').eq('user_id', user.id)
        ]);

        const userData = {
            profile: profile.data,
            meetings: meetings.data,
            calendarConnections: calendarConnections.data,
            exportDate: new Date().toISOString()
        };

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename="user-data.json"');
        return res.send(JSON.stringify(userData, null, 2));
    } catch (error) {
        console.error('Error exporting user data:', error);
        return res.status(500).json({ error: 'Export failed' });
    }
});

// GDPR: Delete user account and all data
router.delete('/user/account', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        await supabaseAdmin.from('profiles').delete().eq('id', user.id);
        await supabaseAdmin.auth.admin.deleteUser(user.id);

        return res.json({ message: 'Account deleted successfully' });
    } catch (error) {
        console.error('Error deleting account:', error);
        return res.status(500).json({ error: 'Account deletion failed' });
    }
});

export default router;
