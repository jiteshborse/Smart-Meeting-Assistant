import { supabaseAdmin } from '../lib/supabase';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';

export interface ExportOptions {
    format: 'pdf' | 'txt' | 'md' | 'json';
    includeTranscript: boolean;
    includeSummary: boolean;
    includeActionItems: boolean;
    includeComments: boolean;
}

export class ExportService {
    async exportMeeting(
        meetingId: string,
        userId: string,
        options: ExportOptions
    ): Promise<{ data: Buffer | string; contentType: string; filename: string }> {
        const { data: meeting, error } = await supabaseAdmin
            .from('meetings')
            .select('*')
            .eq('id', meetingId)
            .single();

        if (error || !meeting) {
            throw new Error('Meeting not found');
        }

        if (meeting.user_id !== userId) {
            const hasAccess = await this.checkAccess(meeting, userId);
            if (!hasAccess) {
                throw new Error('Access denied');
            }
        }

        const { data: comments } = await supabaseAdmin
            .from('comments')
            .select('*')
            .eq('meeting_id', meetingId)
            .order('created_at', { ascending: true });

        if (comments && comments.length > 0) {
            const userIds = [...new Set(comments.map(c => c.user_id))];
            const { data: profiles } = await supabaseAdmin
                .from('profiles')
                .select('id, email, full_name')
                .in('id', userIds);
            const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
            meeting.comments = comments.map(c => ({
                ...c,
                user: profileMap.get(c.user_id) || null
            }));
        } else {
            meeting.comments = [];
        }

        switch (options.format) {
            case 'pdf':
                return this.generatePDF(meeting, options);
            case 'txt':
                return this.generateText(meeting, options);
            case 'md':
                return this.generateMarkdown(meeting, options);
            case 'json':
                return this.generateJSON(meeting, options);
            default:
                throw new Error('Unsupported format');
        }
    }

    private formatTopicLabel(topic: any): string {
        if (typeof topic === 'string') return topic;
        if (topic && typeof topic === 'object') {
            const pct = typeof topic.relevance === 'number' ? ` (${Math.round(topic.relevance * 100)}%)` : '';
            return `${topic.name || 'Topic'}${pct}`;
        }
        return String(topic);
    }

    private getResolvedActionItems(meeting: any): any[] {
        if (Array.isArray(meeting.metadata?.action_items) && meeting.metadata.action_items.length > 0) {
            return meeting.metadata.action_items;
        }
        const aiItems = meeting.metadata?.ai_analysis?.actionItems;
        if (Array.isArray(aiItems)) {
            return aiItems.map((item: any) => ({
                description: item.description,
                assignee: item.assignee || 'Unassigned',
                due_date: item.dueDate || null,
                priority: item.priority || 'medium',
                status: 'pending',
            }));
        }
        return [];
    }

    private async generatePDF(meeting: any, options: ExportOptions) {
        const doc = new jsPDF();
        let yPos = 20;
        const safeTitle = meeting.title || 'Untitled Meeting';

        doc.setFontSize(20);
        doc.text(safeTitle, 20, yPos);
        yPos += 10;

        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text(`Created: ${format(new Date(meeting.created_at), 'PPP')}`, 20, yPos);
        yPos += 5;
        if (meeting.duration) {
            doc.text(`Duration: ${Math.floor(meeting.duration / 60)}m ${meeting.duration % 60}s`, 20, yPos);
            yPos += 5;
        }
        yPos += 10;

        const aiAnalysis = meeting.metadata?.ai_analysis;
        if (options.includeSummary && aiAnalysis) {
            doc.setFontSize(14);
            doc.setTextColor(0);
            doc.text('AI Summary', 20, yPos);
            yPos += 8;

            doc.setFontSize(10);
            doc.setTextColor(60);

            const summary = aiAnalysis.summary;
            if (summary) {
                const execText = typeof summary === 'string' ? summary : summary.executive || '';
                if (execText) {
                    doc.setFont('helvetica', 'bold');
                    doc.text('Executive Summary:', 20, yPos);
                    doc.setFont('helvetica', 'normal');
                    yPos += 5;
                    const lines = doc.splitTextToSize(execText, 170);
                    doc.text(lines, 20, yPos);
                    yPos += lines.length * 5 + 5;
                }
                if (Array.isArray(summary.bulletPoints) && summary.bulletPoints.length > 0) {
                    doc.setFont('helvetica', 'bold');
                    doc.text('Key Takeaways:', 20, yPos);
                    doc.setFont('helvetica', 'normal');
                    yPos += 5;
                    summary.bulletPoints.forEach((pt: string) => {
                        const lines = doc.splitTextToSize(`• ${pt}`, 165);
                        if (yPos + lines.length * 5 > 275) {
                            doc.addPage();
                            yPos = 20;
                        }
                        doc.text(lines, 25, yPos);
                        yPos += lines.length * 5 + 2;
                    });
                    yPos += 3;
                }
            }

            if (Array.isArray(aiAnalysis.topics) && aiAnalysis.topics.length > 0) {
                if (yPos > 260) {
                    doc.addPage();
                    yPos = 20;
                }
                doc.setFont('helvetica', 'bold');
                doc.text('Key Topics:', 20, yPos);
                doc.setFont('helvetica', 'normal');
                yPos += 5;
                aiAnalysis.topics.forEach((topic: any) => {
                    doc.text(`• ${this.formatTopicLabel(topic)}`, 25, yPos);
                    yPos += 5;
                });
                yPos += 5;
            }

            if (Array.isArray(aiAnalysis.decisions) && aiAnalysis.decisions.length > 0) {
                if (yPos > 260) {
                    doc.addPage();
                    yPos = 20;
                }
                doc.setFont('helvetica', 'bold');
                doc.text('Key Decisions:', 20, yPos);
                doc.setFont('helvetica', 'normal');
                yPos += 5;
                aiAnalysis.decisions.forEach((dec: any) => {
                    const lines = doc.splitTextToSize(`• ${dec.description} (${dec.consensus})`, 165);
                    if (yPos + lines.length * 5 > 275) {
                        doc.addPage();
                        yPos = 20;
                    }
                    doc.text(lines, 25, yPos);
                    yPos += lines.length * 5 + 2;
                });
                yPos += 5;
            }
        }

        const actionItems = this.getResolvedActionItems(meeting);
        if (options.includeActionItems && actionItems.length > 0) {
            if (yPos > 240) {
                doc.addPage();
                yPos = 20;
            }

            doc.setFontSize(14);
            doc.setTextColor(0);
            doc.text('Action Items', 20, yPos);
            yPos += 6;

            autoTable(doc, {
                startY: yPos,
                head: [['Description', 'Assignee', 'Priority', 'Status']],
                body: actionItems.map((item: any) => [
                    item.description,
                    item.assignee || 'Unassigned',
                    item.priority || 'medium',
                    item.status || 'pending'
                ]),
                theme: 'striped',
                headStyles: { fillColor: [79, 70, 229] }
            });

            yPos = ((doc as any).lastAutoTable?.finalY || yPos) + 10;
        }

        if (options.includeTranscript && Array.isArray(meeting.metadata?.transcript) && meeting.metadata.transcript.length > 0) {
            if (yPos > 240) {
                doc.addPage();
                yPos = 20;
            }

            doc.setFontSize(14);
            doc.setTextColor(0);
            doc.text('Transcript', 20, yPos);
            yPos += 8;

            doc.setFontSize(10);
            doc.setTextColor(60);

            meeting.metadata.transcript.forEach((segment: any) => {
                const lines = doc.splitTextToSize(`[${segment.speaker || 'Speaker'}] ${segment.text}`, 170);
                if (yPos + lines.length * 5 > 280) {
                    doc.addPage();
                    yPos = 20;
                }
                doc.text(lines, 20, yPos);
                yPos += lines.length * 5 + 2;
            });
        }

        if (options.includeComments && meeting.comments?.length > 0) {
            if (yPos > 240) {
                doc.addPage();
                yPos = 20;
            }

            doc.setFontSize(14);
            doc.setTextColor(0);
            doc.text('Comments', 20, yPos);
            yPos += 8;

            doc.setFontSize(10);
            doc.setTextColor(60);

            meeting.comments.forEach((comment: any) => {
                const user = comment.user?.full_name || comment.user?.email || 'Unknown';
                const date = format(new Date(comment.created_at), 'MMM d, yyyy');
                const lines = doc.splitTextToSize(`${user} (${date}): ${comment.content}`, 170);
                if (yPos + lines.length * 5 > 280) {
                    doc.addPage();
                    yPos = 20;
                }
                doc.text(lines, 20, yPos);
                yPos += lines.length * 5 + 2;
            });
        }

        return {
            data: Buffer.from(doc.output('arraybuffer')),
            contentType: 'application/pdf',
            filename: `${safeTitle.replace(/[^a-z0-9]/gi, '_')}.pdf`
        };
    }

    private async generateText(meeting: any, options: ExportOptions) {
        const safeTitle = meeting.title || 'Untitled Meeting';
        let text = `${safeTitle}\n${'='.repeat(safeTitle.length)}\n\n`;
        text += `Created: ${format(new Date(meeting.created_at), 'PPP')}\n`;
        if (meeting.duration) {
            text += `Duration: ${Math.floor(meeting.duration / 60)}m ${meeting.duration % 60}s\n`;
        }
        text += '\n';

        const aiAnalysis = meeting.metadata?.ai_analysis;
        if (options.includeSummary && aiAnalysis) {
            text += 'SUMMARY\n-------\n';
            const summary = aiAnalysis.summary;
            if (summary) {
                const summaryText = typeof summary === 'string' ? summary : summary.executive || summary.detailed || '';
                if (summaryText) text += `${summaryText}\n\n`;
                if (Array.isArray(summary.bulletPoints) && summary.bulletPoints.length > 0) {
                    text += 'Key Points:\n';
                    summary.bulletPoints.forEach((p: string) => {
                        text += `• ${p}\n`;
                    });
                    text += '\n';
                }
            }
            if (Array.isArray(aiAnalysis.topics) && aiAnalysis.topics.length > 0) {
                text += 'Key Topics:\n';
                aiAnalysis.topics.forEach((topic: any) => {
                    text += `• ${this.formatTopicLabel(topic)}\n`;
                });
                text += '\n';
            }
            if (Array.isArray(aiAnalysis.decisions) && aiAnalysis.decisions.length > 0) {
                text += 'Decisions:\n';
                aiAnalysis.decisions.forEach((dec: any) => {
                    text += `• ${dec.description} [${dec.consensus}]\n`;
                });
                text += '\n';
            }
        }

        const actionItems = this.getResolvedActionItems(meeting);
        if (options.includeActionItems && actionItems.length > 0) {
            text += 'ACTION ITEMS\n------------\n';
            actionItems.forEach((item: any) => {
                text += `• [${item.status || 'pending'}] ${item.description}\n`;
                text += `  Assignee: ${item.assignee || 'Unassigned'} | Priority: ${item.priority || 'medium'}\n`;
            });
            text += '\n';
        }

        if (options.includeTranscript && Array.isArray(meeting.metadata?.transcript)) {
            text += 'TRANSCRIPT\n----------\n';
            meeting.metadata.transcript.forEach((segment: any) => {
                text += `[${segment.speaker || 'Speaker'}] ${segment.text}\n`;
            });
            text += '\n';
        }

        if (options.includeComments && meeting.comments?.length > 0) {
            text += 'COMMENTS\n--------\n';
            meeting.comments.forEach((comment: any) => {
                const user = comment.user?.full_name || comment.user?.email || 'Unknown';
                const date = format(new Date(comment.created_at), 'MMM d, yyyy');
                text += `${user} (${date}):\n${comment.content}\n\n`;
            });
        }

        return {
            data: text,
            contentType: 'text/plain',
            filename: `${safeTitle.replace(/[^a-z0-9]/gi, '_')}.txt`
        };
    }

    private async generateMarkdown(meeting: any, options: ExportOptions) {
        const safeTitle = meeting.title || 'Untitled Meeting';
        let md = `# ${safeTitle}\n\n`;
        md += `- **Date:** ${format(new Date(meeting.created_at), 'PPP')}\n`;
        if (meeting.duration) {
            md += `- **Duration:** ${Math.floor(meeting.duration / 60)}m ${meeting.duration % 60}s\n`;
        }
        md += `- **Status:** ${meeting.status}\n\n`;

        const aiAnalysis = meeting.metadata?.ai_analysis;
        if (options.includeSummary && aiAnalysis) {
            md += `## Summary\n\n`;
            const summary = aiAnalysis.summary;
            if (summary) {
                if (summary.executive) md += `### Executive Summary\n${summary.executive}\n\n`;
                if (summary.detailed) md += `### Detailed Notes\n${summary.detailed}\n\n`;
                if (Array.isArray(summary.bulletPoints) && summary.bulletPoints.length > 0) {
                    md += `### Key Takeaways\n${summary.bulletPoints.map((p: string) => `- ${p}`).join('\n')}\n\n`;
                }
            }
            if (Array.isArray(aiAnalysis.topics) && aiAnalysis.topics.length > 0) {
                md += `### Topics\n${aiAnalysis.topics.map((t: any) => `- ${this.formatTopicLabel(t)}`).join('\n')}\n\n`;
            }
            if (Array.isArray(aiAnalysis.decisions) && aiAnalysis.decisions.length > 0) {
                md += `### Decisions\n${aiAnalysis.decisions.map((d: any) => `- **${d.consensus}**: ${d.description}`).join('\n')}\n\n`;
            }
        }

        const actionItems = this.getResolvedActionItems(meeting);
        if (options.includeActionItems && actionItems.length > 0) {
            md += `## Action Items\n\n`;
            actionItems.forEach((item: any) => {
                const check = item.status === 'completed' ? 'x' : ' ';
                md += `- [${check}] ${item.description} *(Assignee: ${item.assignee || 'Unassigned'}, Priority: ${item.priority || 'medium'})*\n`;
            });
            md += '\n';
        }

        if (options.includeTranscript && Array.isArray(meeting.metadata?.transcript)) {
            md += `## Transcript\n\n`;
            meeting.metadata.transcript.forEach((segment: any) => {
                md += `**${segment.speaker || 'Speaker'}:** ${segment.text}\n\n`;
            });
        }

        if (options.includeComments && meeting.comments?.length > 0) {
            md += `## Comments\n\n`;
            meeting.comments.forEach((comment: any) => {
                const user = comment.user?.full_name || comment.user?.email || 'Unknown';
                const date = format(new Date(comment.created_at), 'MMM d, yyyy');
                md += `> **${user}** (${date}): ${comment.content}\n\n`;
            });
        }

        return {
            data: md,
            contentType: 'text/markdown',
            filename: `${safeTitle.replace(/[^a-z0-9]/gi, '_')}.md`
        };
    }

    private async generateJSON(meeting: any, options: ExportOptions) {
        const safeTitle = meeting.title || 'Untitled Meeting';
        const exportData: any = {
            id: meeting.id,
            title: safeTitle,
            created_at: meeting.created_at,
            duration: meeting.duration,
            status: meeting.status
        };

        if (options.includeSummary) {
            exportData.summary = meeting.metadata?.ai_analysis?.summary || null;
            exportData.topics = meeting.metadata?.ai_analysis?.topics || [];
            exportData.decisions = meeting.metadata?.ai_analysis?.decisions || [];
            exportData.sentiment = meeting.metadata?.ai_analysis?.sentiment || null;
        }

        if (options.includeActionItems) {
            exportData.actionItems = this.getResolvedActionItems(meeting);
        }

        if (options.includeTranscript) {
            exportData.transcript = meeting.metadata?.transcript || [];
        }

        if (options.includeComments) {
            exportData.comments = meeting.comments?.map((c: any) => ({
                user: c.user?.email,
                content: c.content,
                created_at: c.created_at
            })) || [];
        }

        return {
            data: JSON.stringify(exportData, null, 2),
            contentType: 'application/json',
            filename: `${safeTitle.replace(/[^a-z0-9]/gi, '_')}.json`
        };
    }

    private async checkAccess(meeting: any, userId: string): Promise<boolean> {
        if (meeting.visibility === 'public') return true;

        if (meeting.visibility === 'organization' && meeting.organization_id) {
            const { data } = await supabaseAdmin
                .from('organization_members')
                .select('id')
                .eq('organization_id', meeting.organization_id)
                .eq('user_id', userId)
                .single();
            return !!data;
        }

        if (Array.isArray(meeting.shared_with)) {
            if (meeting.shared_with.includes(userId)) return true;
            for (const entry of meeting.shared_with) {
                if (typeof entry === 'string' && entry.startsWith('team:')) {
                    if (await this.userInTeam(userId, entry.replace('team:', ''))) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    private async userInTeam(userId: string, teamId: string): Promise<boolean> {
        const { data } = await supabaseAdmin
            .from('team_members')
            .select('id')
            .eq('team_id', teamId)
            .eq('user_id', userId)
            .single();
        return !!data;
    }
}

export const exportService = new ExportService();
