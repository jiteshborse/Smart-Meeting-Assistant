import { supabaseAdmin } from '../lib/supabase';

export interface SearchResult {
    id: string;
    title: string;
    created_at: string;
    user_id: string;
    visibility?: string;
    rank: number;
    highlights: {
        title?: string;
        summary?: string;
        transcript?: string;
    };
}

export class SearchService {
    async search(
        query: string,
        userId: string,
        organizationId?: string | null,
        limit: number = 20
    ): Promise<SearchResult[]> {
        try {
            const cleanQuery = query.trim();
            if (!cleanQuery) return [];

            // Get user's organization memberships for access filtering
            const { data: memberships } = await supabaseAdmin
                .from('organization_members')
                .select('organization_id')
                .eq('user_id', userId);
            const orgIds = new Set((memberships || []).map((m) => m.organization_id));
            if (organizationId) orgIds.add(organizationId);

            // Attempt full-text search on materialized view first
            let candidateIds: string[] = [];
            try {
                const { data: viewData, error: viewError } = await supabaseAdmin
                    .from('meeting_search')
                    .select('id, user_id, visibility, shared_with, organization_id')
                    .textSearch('search_vector', cleanQuery, { type: 'websearch' })
                    .limit(limit * 2);

                if (!viewError && viewData) {
                    candidateIds = viewData
                        .filter((row: any) => this.hasAccess(row, userId, orgIds))
                        .map((row: any) => row.id);
                }
            } catch {
                // Ignore and fall back to table query
            }

            // Fallback / supplement: search meetings table directly (handles freshly created meetings before view refresh)
            const { data: tableMeetings, error: tableError } = await supabaseAdmin
                .from('meetings')
                .select('id, title, created_at, user_id, visibility, shared_with, organization_id, metadata')
                .order('created_at', { ascending: false })
                .limit(100);

            if (tableError) throw tableError;

            const queryLower = cleanQuery.toLowerCase();
            const candidateSet = new Set(candidateIds);

            const matched = (tableMeetings || []).filter((m: any) => {
                if (!this.hasAccess(m, userId, orgIds)) return false;
                if (candidateSet.has(m.id)) return true;

                const titleMatch = (m.title || '').toLowerCase().includes(queryLower);
                const summaryObj = m.metadata?.ai_analysis?.summary;
                const summaryText = typeof summaryObj === 'string'
                    ? summaryObj
                    : `${summaryObj?.executive || ''} ${summaryObj?.detailed || ''}`;
                const summaryMatch = summaryText.toLowerCase().includes(queryLower);
                const transcriptText = this.extractTranscriptText(m.metadata);
                const transcriptMatch = transcriptText.toLowerCase().includes(queryLower);

                return titleMatch || summaryMatch || transcriptMatch;
            });

            return matched.slice(0, limit).map((m: any, index: number) => ({
                id: m.id,
                title: m.title,
                created_at: m.created_at,
                user_id: m.user_id,
                visibility: m.visibility,
                rank: Math.max(0.5, 1 - index * 0.04),
                highlights: this.buildHighlights(m, cleanQuery),
            }));
        } catch (error) {
            console.error('Error searching meetings:', error);
            return [];
        }
    }

    private hasAccess(meeting: any, userId: string, orgIds: Set<string>): boolean {
        if (meeting.user_id === userId) return true;
        if (meeting.visibility === 'public') return true;
        if (meeting.visibility === 'organization' && meeting.organization_id && orgIds.has(meeting.organization_id)) {
            return true;
        }
        if (Array.isArray(meeting.shared_with) && meeting.shared_with.includes(userId)) {
            return true;
        }
        return false;
    }

    private extractTranscriptText(metadata: any): string {
        if (!metadata) return '';
        if (typeof metadata.transcript_text === 'string') return metadata.transcript_text;
        if (Array.isArray(metadata.transcript)) {
            return metadata.transcript.map((seg: any) => `${seg.speaker || ''}: ${seg.text || ''}`).join(' ');
        }
        if (typeof metadata.transcript === 'string') return metadata.transcript;
        return '';
    }

    private buildHighlights(data: any, query: string): SearchResult['highlights'] {
        const highlights: SearchResult['highlights'] = {};
        const queryLower = query.toLowerCase();

        if (data.title && data.title.toLowerCase().includes(queryLower)) {
            highlights.title = this.highlightText(data.title, query);
        }

        const aiAnalysis = data.metadata?.ai_analysis;
        if (aiAnalysis?.summary) {
            const summaryText = typeof aiAnalysis.summary === 'string'
                ? aiAnalysis.summary
                : aiAnalysis.summary.executive || aiAnalysis.summary.detailed || '';
            if (summaryText.toLowerCase().includes(queryLower)) {
                highlights.summary = this.highlightText(summaryText, query, 200);
            }
        }

        const transcriptText = this.extractTranscriptText(data.metadata);
        if (transcriptText && transcriptText.toLowerCase().includes(queryLower)) {
            highlights.transcript = this.highlightText(transcriptText, query, 300);
        }

        return highlights;
    }

    private highlightText(text: string, query: string, maxLength: number = 150): string {
        const index = text.toLowerCase().indexOf(query.toLowerCase());
        if (index === -1) return text.substring(0, maxLength);

        const start = Math.max(0, index - 50);
        const end = Math.min(text.length, index + query.length + 50);

        let excerpt = text.substring(start, end);
        if (start > 0) excerpt = '...' + excerpt;
        if (end < text.length) excerpt = excerpt + '...';

        const regex = new RegExp(`(${this.escapeRegex(query)})`, 'gi');
        excerpt = excerpt.replace(regex, '<mark>$1</mark>');

        return excerpt;
    }

    private escapeRegex(str: string): string {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

export const searchService = new SearchService();
