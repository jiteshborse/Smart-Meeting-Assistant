import { randomBytes } from 'crypto';
import { supabaseAdmin } from '../lib/supabase';
import { Resend } from 'resend';
import dotenv from 'dotenv';

dotenv.config();

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

export interface InvitationData {
    email: string;
    organizationId: string;
    role: 'admin' | 'member' | 'viewer';
    invitedBy: string;
}

export class InvitationService {
    private generateToken(): string {
        return randomBytes(32).toString('hex');
    }

    async createInvitation(data: InvitationData): Promise<{ token: string; expiresAt: Date }> {
        const token = this.generateToken();
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);

        const { error } = await supabaseAdmin
            .from('invitations')
            .insert({
                organization_id: data.organizationId,
                email: data.email,
                role: data.role,
                invited_by: data.invitedBy,
                token,
                accepted: false,
                expires_at: expiresAt.toISOString()
            });

        if (error) throw error;

        return { token, expiresAt };
    }

    async sendInvitationEmail(
        email: string,
        token: string,
        organizationName: string,
        inviterName: string
    ): Promise<void> {
        const inviteUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/invite/${token}`;

        try {
            if (!resend) {
                console.log('[Dev] No RESEND_API_KEY set. Invitation URL:', inviteUrl);
                return;
            }

            await resend.emails.send({
                from: process.env.EMAIL_FROM || 'Smart Meeting Assistant <invitations@smartmeeting.app>',
                to: email,
                subject: `You've been invited to join ${organizationName}`,
                html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #333;">You're Invited!</h1>
            <p>${inviterName} has invited you to join <strong>${organizationName}</strong> on Smart Meeting Assistant.</p>
            <div style="background: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <p style="margin: 0;">Click the button below to accept the invitation and join the workspace.</p>
            </div>
            <a href="${inviteUrl}"
               style="display: inline-block; background: #4f46e5; color: white; padding: 12px 24px;
                      text-decoration: none; border-radius: 6px; font-weight: bold;">
              Accept Invitation
            </a>
            <p style="margin-top: 20px; color: #666; font-size: 14px;">
              This invitation will expire in 7 days. If you didn't expect this invitation, you can ignore this email.
            </p>
          </div>
        `
            });
        } catch (error) {
            console.error('Error sending invitation email:', error);
            if (process.env.NODE_ENV === 'development') {
                console.log('Invitation URL:', inviteUrl);
            }
        }
    }

    async acceptInvitation(token: string, userId: string): Promise<void> {
        const { data: invitation, error: fetchError } = await supabaseAdmin
            .from('invitations')
            .select('*')
            .eq('token', token)
            .single();

        if (fetchError || !invitation) {
            throw new Error('Invalid invitation token');
        }

        if (new Date(invitation.expires_at) < new Date()) {
            throw new Error('Invitation has expired');
        }

        if (invitation.accepted || invitation.accepted_at) {
            throw new Error('Invitation already accepted');
        }

        // Upsert avoids error if user is already a member
        const { error: memberError } = await supabaseAdmin
            .from('organization_members')
            .upsert({
                organization_id: invitation.organization_id,
                user_id: userId,
                role: invitation.role,
                invited_by: invitation.invited_by
            }, {
                onConflict: 'organization_id,user_id'
            });

        if (memberError) throw memberError;

        const { error: updateError } = await supabaseAdmin
            .from('invitations')
            .update({
                accepted: true,
                accepted_at: new Date().toISOString()
            })
            .eq('id', invitation.id);

        if (updateError) throw updateError;
    }

    async getPendingInvitations(organizationId: string): Promise<any[]> {
        const { data, error } = await supabaseAdmin
            .from('invitations')
            .select('*')
            .eq('organization_id', organizationId)
            .eq('accepted', false)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false });

        if (error) throw error;
        return data || [];
    }

    async revokeInvitation(invitationId: string): Promise<void> {
        const { error } = await supabaseAdmin
            .from('invitations')
            .delete()
            .eq('id', invitationId);

        if (error) throw error;
    }

    async resendInvitation(invitationId: string): Promise<void> {
        const { data: invitation, error } = await supabaseAdmin
            .from('invitations')
            .select('*')
            .eq('id', invitationId)
            .single();

        if (error || !invitation) {
            throw new Error('Invitation not found');
        }

        if (invitation.accepted || invitation.accepted_at) {
            throw new Error('Invitation already accepted');
        }

        if (new Date(invitation.expires_at) < new Date()) {
            throw new Error('Invitation has expired');
        }

        const [{ data: org }, { data: inviter }] = await Promise.all([
            supabaseAdmin.from('organizations').select('name').eq('id', invitation.organization_id).single(),
            supabaseAdmin.from('profiles').select('full_name, email').eq('id', invitation.invited_by).single(),
        ]);

        await this.sendInvitationEmail(
            invitation.email,
            invitation.token,
            org?.name || 'Workspace',
            inviter?.full_name || inviter?.email || 'A teammate'
        );
    }
}

export const invitationService = new InvitationService();
