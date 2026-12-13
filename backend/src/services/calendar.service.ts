import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { supabaseAdmin } from '../lib/supabase';
import dotenv from 'dotenv';

dotenv.config();

export interface CalendarEvent {
    id: string;
    summary: string;
    description?: string;
    start: Date;
    end: Date;
    attendees?: { email: string; responseStatus?: string }[];
    location?: string;
    hangoutLink?: string;
}

export class GoogleCalendarService {
    private createOAuthClient(): OAuth2Client {
        return new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            process.env.GOOGLE_REDIRECT_URI
        );
    }

    // Generate auth URL for frontend
    getAuthUrl(userId: string): string {
        const client = this.createOAuthClient();
        return client.generateAuthUrl({
            access_type: 'offline',
            scope: [
                'https://www.googleapis.com/auth/calendar.readonly',
                'https://www.googleapis.com/auth/calendar.events',
                'https://www.googleapis.com/auth/userinfo.email',
                'https://www.googleapis.com/auth/userinfo.profile'
            ],
            state: userId,
            prompt: 'consent'
        });
    }

    // Handle OAuth callback
    async handleCallback(code: string, userId: string): Promise<void> {
        const client = this.createOAuthClient();
        const { tokens } = await client.getToken(code);

        if (!tokens.access_token || !tokens.expiry_date) {
            throw new Error('Missing required tokens');
        }

        client.setCredentials(tokens);
        const oauth2 = google.oauth2({ version: 'v2', auth: client });
        const userInfo = await oauth2.userinfo.get();
        const email = userInfo.data.email;

        if (!email) {
            throw new Error('Could not get user email');
        }

        const expiryIso = new Date(tokens.expiry_date).toISOString();

        // Check existing connection in case Google didn't re-issue refresh_token
        let refreshToken = tokens.refresh_token;
        if (!refreshToken) {
            const { data: existing } = await supabaseAdmin
                .from('calendar_connections')
                .select('refresh_token')
                .eq('user_id', userId)
                .single();
            refreshToken = existing?.refresh_token;
        }

        if (!refreshToken) {
            throw new Error('Missing refresh token from Google OAuth');
        }

        const { error } = await supabaseAdmin
            .from('calendar_connections')
            .upsert({
                user_id: userId,
                provider: 'google',
                email,
                access_token: tokens.access_token,
                refresh_token: refreshToken,
                expires_at: expiryIso,
                token_expiry: expiryIso,
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'user_id'
            });

        if (error) throw error;
    }

    private async getConnection(userId: string) {
        const { data, error } = await supabaseAdmin
            .from('calendar_connections')
            .select('*')
            .eq('user_id', userId)
            .single();

        if (error || !data) {
            throw new Error('No calendar connection found');
        }

        return data;
    }

    // Get authenticated per-request client for user
    private async getAuthClient(userId: string): Promise<OAuth2Client> {
        const connection = await this.getConnection(userId);
        const expiresAtStr = connection.expires_at || connection.token_expiry;
        const expiresAt = new Date(expiresAtStr || 0);
        const now = new Date();

        if (expiresAt <= now) {
            return await this.refreshToken(userId, connection.refresh_token);
        }

        const client = this.createOAuthClient();
        client.setCredentials({
            access_token: connection.access_token,
            refresh_token: connection.refresh_token,
            expiry_date: expiresAt.getTime()
        });

        return client;
    }

    private async refreshToken(userId: string, refreshToken: string): Promise<OAuth2Client> {
        const client = this.createOAuthClient();
        try {
            client.setCredentials({ refresh_token: refreshToken });
            const { credentials } = await client.refreshAccessToken();

            if (!credentials.access_token || !credentials.expiry_date) {
                throw new Error('Failed to refresh token');
            }

            const expiryIso = new Date(credentials.expiry_date).toISOString();

            const { error } = await supabaseAdmin
                .from('calendar_connections')
                .update({
                    access_token: credentials.access_token,
                    expires_at: expiryIso,
                    token_expiry: expiryIso,
                    updated_at: new Date().toISOString()
                })
                .eq('user_id', userId);

            if (error) throw error;

            client.setCredentials(credentials);
            return client;
        } catch (error: any) {
            const isInvalidGrant =
                error?.response?.data?.error === 'invalid_grant' ||
                error?.cause?.message === 'invalid_grant' ||
                error?.message?.includes('invalid_grant');

            if (isInvalidGrant) {
                console.warn(`[Calendar] Refresh token revoked for user ${userId} — clearing connection.`);
                await supabaseAdmin
                    .from('calendar_connections')
                    .delete()
                    .eq('user_id', userId);

                throw new Error('CALENDAR_DISCONNECTED');
            }

            console.error('Error refreshing token:', error);
            throw new Error('Failed to refresh calendar token');
        }
    }

    async getUpcomingEvents(userId: string, maxResults: number = 50): Promise<CalendarEvent[]> {
        const auth = await this.getAuthClient(userId);
        const calendar = google.calendar({ version: 'v3', auth });

        const response = await calendar.events.list({
            calendarId: 'primary',
            timeMin: new Date().toISOString(),
            maxResults,
            singleEvents: true,
            orderBy: 'startTime'
        });

        const events = response.data.items || [];

        return events.map(event => ({
            id: event.id || '',
            summary: event.summary || 'Untitled Event',
            description: event.description || undefined,
            start: new Date(event.start?.dateTime || event.start?.date || ''),
            end: new Date(event.end?.dateTime || event.end?.date || ''),
            attendees: event.attendees?.map(a => ({
                email: a.email || '',
                responseStatus: a.responseStatus || undefined
            })),
            location: event.location || undefined,
            hangoutLink: event.hangoutLink || undefined
        }));
    }

    async createEvent(
        userId: string,
        event: Omit<CalendarEvent, 'id'>,
        meetingId?: string
    ): Promise<CalendarEvent> {
        const auth = await this.getAuthClient(userId);
        const calendar = google.calendar({ version: 'v3', auth });
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

        const response = await calendar.events.insert({
            calendarId: 'primary',
            requestBody: {
                summary: event.summary,
                description: event.description,
                start: { dateTime: event.start.toISOString(), timeZone },
                end: { dateTime: event.end.toISOString(), timeZone },
                attendees: event.attendees?.map(a => ({ email: a.email })),
                location: event.location,
                conferenceData: event.hangoutLink ? {
                    createRequest: {
                        requestId: `${Date.now()}`,
                        conferenceSolutionKey: { type: 'hangoutsMeet' }
                    }
                } : undefined
            },
            conferenceDataVersion: event.hangoutLink ? 1 : 0
        });

        const createdEvent = response.data;

        if (meetingId) {
            await supabaseAdmin
                .from('calendar_events')
                .insert({
                    user_id: userId,
                    google_event_id: createdEvent.id || '',
                    calendar_event_id: createdEvent.id || '',
                    summary: createdEvent.summary || '',
                    description: createdEvent.description,
                    start_time: createdEvent.start?.dateTime || createdEvent.start?.date,
                    end_time: createdEvent.end?.dateTime || createdEvent.end?.date,
                    attendees: createdEvent.attendees || [],
                    meet_link: createdEvent.hangoutLink || null,
                    meeting_id: meetingId,
                    raw_data: createdEvent
                });
        }

        return {
            id: createdEvent.id || '',
            summary: createdEvent.summary || '',
            description: createdEvent.description || undefined,
            start: new Date(createdEvent.start?.dateTime || createdEvent.start?.date || ''),
            end: new Date(createdEvent.end?.dateTime || createdEvent.end?.date || ''),
            attendees: createdEvent.attendees?.map(a => ({
                email: a.email || '',
                responseStatus: a.responseStatus || undefined
            })),
            location: createdEvent.location || undefined,
            hangoutLink: createdEvent.hangoutLink || undefined
        };
    }

    async updateEvent(
        userId: string,
        eventId: string,
        updates: Partial<Omit<CalendarEvent, 'id'>>
    ): Promise<void> {
        const auth = await this.getAuthClient(userId);
        const calendar = google.calendar({ version: 'v3', auth });
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

        const requestBody: any = {};
        if (updates.summary) requestBody.summary = updates.summary;
        if (updates.description) requestBody.description = updates.description;
        if (updates.start) {
            requestBody.start = { dateTime: updates.start.toISOString(), timeZone };
        }
        if (updates.end) {
            requestBody.end = { dateTime: updates.end.toISOString(), timeZone };
        }
        if (updates.attendees) {
            requestBody.attendees = updates.attendees.map(a => ({ email: a.email }));
        }

        await calendar.events.update({
            calendarId: 'primary',
            eventId,
            requestBody
        });
    }

    async disconnect(userId: string): Promise<void> {
        const { error } = await supabaseAdmin
            .from('calendar_connections')
            .delete()
            .eq('user_id', userId);

        if (error) throw error;
    }
}

export const googleCalendarService = new GoogleCalendarService();
