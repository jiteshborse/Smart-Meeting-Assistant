import { Router, Request, Response } from 'express';
import { invitationService } from '../services/invitation.service';
import { supabaseAdmin } from '../lib/supabase';

const router = Router();

// Create invitation
router.post('/invitations', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        const { email, organizationId, role } = req.body;

        const { data: existingMember } = await supabaseAdmin
            .from('organization_members')
            .select('*')
            .eq('organization_id', organizationId)
            .eq('user_id', user.id)
            .single();

        if (!existingMember || !['owner', 'admin'].includes(existingMember.role)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        const { data: org } = await supabaseAdmin
            .from('organizations')
            .select('name')
            .eq('id', organizationId)
            .single();

        const { data: inviter } = await supabaseAdmin
            .from('profiles')
            .select('full_name, email')
            .eq('id', user.id)
            .single();

        const { token: inviteToken, expiresAt } = await invitationService.createInvitation({
            email,
            organizationId,
            role,
            invitedBy: user.id
        });

        await invitationService.sendInvitationEmail(
            email,
            inviteToken,
            org?.name || 'Unknown Organization',
            inviter?.full_name || inviter?.email || 'A team member'
        );

        return res.json({
            message: 'Invitation sent successfully',
            inviteUrl: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/invite/${inviteToken}`,
            expiresAt
        });
    } catch (error) {
        console.error('Error creating invitation:', error);
        return res.status(500).json({ error: 'Failed to send invitation' });
    }
});

// Accept invitation
router.post('/invitations/:token/accept', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        const invitationToken = String(req.params.token);
        await invitationService.acceptInvitation(invitationToken, user.id);

        return res.json({ message: 'Invitation accepted successfully' });
    } catch (error: any) {
        console.error('Error accepting invitation:', error);
        return res.status(400).json({ error: error?.message || 'Failed to accept invitation' });
    }
});

// Get pending invitations
router.get('/organizations/:organizationId/invitations', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        const organizationId = String(req.params.organizationId);

        const { data: member } = await supabaseAdmin
            .from('organization_members')
            .select('role')
            .eq('organization_id', organizationId)
            .eq('user_id', user.id)
            .single();

        if (!member || !['owner', 'admin'].includes(member.role)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        const invitations = await invitationService.getPendingInvitations(organizationId);
        return res.json({ invitations });
    } catch (error) {
        console.error('Error fetching invitations:', error);
        return res.status(500).json({ error: 'Failed to fetch invitations' });
    }
});

// Resend invitation
router.post('/invitations/:invitationId/resend', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        await invitationService.resendInvitation(String(req.params.invitationId));
        return res.json({ message: 'Invitation resent' });
    } catch (error: any) {
        return res.status(400).json({ error: error?.message || 'Failed to resend invitation' });
    }
});

// Revoke invitation
router.delete('/invitations/:invitationId', async (req: Request, res: Response) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        if (!token) return res.status(401).json({ error: 'Unauthorized' });

        const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
        if (userError || !user) return res.status(401).json({ error: 'Invalid token' });

        await invitationService.revokeInvitation(String(req.params.invitationId));
        return res.json({ message: 'Invitation revoked' });
    } catch (error: any) {
        return res.status(400).json({ error: error?.message || 'Failed to revoke invitation' });
    }
});

export default router;
