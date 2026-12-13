import { analytics } from './analytics';

export const trackEvent = {
    // User events
    userSignedUp: (method: string) => {
        analytics.track('User Signed Up', { method });
    },

    userLoggedIn: (method: string) => {
        analytics.track('User Logged In', { method });
    },

    // Meeting events
    meetingStarted: (hasTitle: boolean) => {
        analytics.track('Meeting Started', { hasTitle });
    },

    meetingCompleted: (duration: number, segmentCount: number) => {
        analytics.track('Meeting Completed', {
            duration,
            segmentCount,
            durationMinutes: Math.floor(duration / 60)
        });
    },

    meetingSaved: (hasTranscript: boolean, online: boolean) => {
        analytics.track('Meeting Saved', { hasTranscript, online });
    },

    // AI events
    aiAnalysisTriggered: (meetingId: string) => {
        analytics.track('AI Analysis Triggered', { meetingId });
    },

    aiAnalysisCompleted: (meetingId: string, duration: number) => {
        analytics.track('AI Analysis Completed', {
            meetingId,
            processingTime: duration
        });
    },

    // Feature usage
    calendarConnected: (provider: string) => {
        analytics.track('Calendar Connected', { provider });
    },

    meetingShared: (visibility: string, recipientCount: number) => {
        analytics.track('Meeting Shared', { visibility, recipientCount });
    },

    commentAdded: (hasMentions: boolean) => {
        analytics.track('Comment Added', { hasMentions });
    },

    exportCreated: (format: string, includeOptions: string[]) => {
        analytics.track('Export Created', { format, includeOptions });
    },

    searchPerformed: (queryLength: number, resultCount: number) => {
        analytics.track('Search Performed', {
            queryLength,
            resultCount,
            hasResults: resultCount > 0
        });
    },

    // Error events
    errorOccurred: (error: Error, context: string) => {
        analytics.track('Error Occurred', {
            error: error.message,
            context,
            stack: error.stack
        });
    }
};