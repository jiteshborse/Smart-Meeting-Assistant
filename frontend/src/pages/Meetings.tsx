import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMeetingStore } from '../stores/meetingStore';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { AIStatusBadge } from '../components/meeting/AIStatusBadge';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { useToast } from '../components/ui/use-toast';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../components/ui/select';
import {
    Mic,
    Search,
    Clock,
    Calendar,
    LayoutGrid,
    List,
    CheckSquare,
    Trash2,
    Lock,
    Users,
    Building2,
    Globe,
    ArrowUpRight,
    FileText
} from 'lucide-react';
import { formatDuration } from '../lib/utils';
import { format } from 'date-fns';
import type { Meeting } from '../types/database';

export default function Meetings() {
    const navigate = useNavigate();
    const { toast } = useToast();
    const { meetings, fetchMeetings, deleteMeeting, isLoading } = useMeetingStore();

    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [visibilityFilter, setVisibilityFilter] = useState<string>('all');
    const [sentimentFilter, setSentimentFilter] = useState<string>('all');
    const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'duration' | 'title'>('newest');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
    const [meetingToDelete, setMeetingToDelete] = useState<Meeting | null>(null);

    useEffect(() => {
        fetchMeetings();
    }, [fetchMeetings]);

    const filteredMeetings = useMemo(() => {
        return meetings
            .filter((m) => {
                if (statusFilter !== 'all' && m.status !== statusFilter) return false;
                if (visibilityFilter !== 'all' && (m.visibility || 'private') !== visibilityFilter) return false;
                if (sentimentFilter !== 'all') {
                    const emotion = m.metadata?.ai_analysis?.sentiment?.primaryEmotion;
                    if (emotion !== sentimentFilter) return false;
                }
                if (searchQuery.trim()) {
                    const q = searchQuery.toLowerCase();
                    const titleMatch = m.title.toLowerCase().includes(q);
                    const execSummary = m.metadata?.ai_analysis?.summary?.executive?.toLowerCase() || '';
                    const topics = (m.metadata?.ai_analysis?.topics || [])
                        .map((t) => (typeof t === 'string' ? t : t.name))
                        .join(' ')
                        .toLowerCase();
                    if (!titleMatch && !execSummary.includes(q) && !topics.includes(q)) return false;
                }
                return true;
            })
            .sort((a, b) => {
                switch (sortBy) {
                    case 'oldest':
                        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
                    case 'duration':
                        return (b.duration || 0) - (a.duration || 0);
                    case 'title':
                        return a.title.localeCompare(b.title);
                    case 'newest':
                    default:
                        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
                }
            });
    }, [meetings, statusFilter, visibilityFilter, sentimentFilter, searchQuery, sortBy]);

    const getActionStats = (meeting: Meeting) => {
        const persisted = meeting.metadata?.action_items;
        if (persisted && persisted.length > 0) {
            return {
                total: persisted.length,
                done: persisted.filter((i) => i.status === 'completed').length,
            };
        }
        const aiFallback = meeting.metadata?.ai_analysis?.actionItems || [];
        return { total: aiFallback.length, done: 0 };
    };

    const getVisibilityIcon = (vis?: string) => {
        switch (vis) {
            case 'public': return <Globe className="h-3 w-3" />;
            case 'organization': return <Building2 className="h-3 w-3" />;
            case 'team': return <Users className="h-3 w-3" />;
            default: return <Lock className="h-3 w-3" />;
        }
    };

    const handleDelete = async () => {
        if (!meetingToDelete) return;
        try {
            await deleteMeeting(meetingToDelete.id);
            toast({ title: 'Meeting deleted', description: `"${meetingToDelete.title}" was removed.` });
        } catch {
            toast({ title: 'Error', description: 'Failed to delete meeting.', variant: 'destructive' });
        } finally {
            setMeetingToDelete(null);
        }
    };

    return (
        <div className="container max-w-6xl mx-auto py-4 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Meetings Library</h1>
                    <p className="text-muted-foreground">
                        Browse, filter, and revisit all your recorded and shared meetings
                    </p>
                </div>
                <Button onClick={() => navigate('/meetings/new')} size="lg">
                    <Mic className="h-4 w-4 mr-2" />
                    New Meeting
                </Button>
            </div>

            {/* Filters Bar */}
            <Card>
                <CardContent className="p-4">
                    <div className="flex flex-col lg:flex-row gap-3">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Filter by title, summary, or topic..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-9"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="w-[140px]">
                                    <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Statuses</SelectItem>
                                    <SelectItem value="completed">Completed</SelectItem>
                                    <SelectItem value="processing">Processing</SelectItem>
                                    <SelectItem value="pending">Pending</SelectItem>
                                    <SelectItem value="failed">Failed</SelectItem>
                                </SelectContent>
                            </Select>

                            <Select value={visibilityFilter} onValueChange={setVisibilityFilter}>
                                <SelectTrigger className="w-[145px]">
                                    <SelectValue placeholder="Visibility" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Visibility</SelectItem>
                                    <SelectItem value="private">Private</SelectItem>
                                    <SelectItem value="team">Team</SelectItem>
                                    <SelectItem value="organization">Organization</SelectItem>
                                    <SelectItem value="public">Public</SelectItem>
                                </SelectContent>
                            </Select>

                            <Select value={sentimentFilter} onValueChange={setSentimentFilter}>
                                <SelectTrigger className="w-[140px]">
                                    <SelectValue placeholder="Sentiment" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Sentiment</SelectItem>
                                    <SelectItem value="positive">Positive</SelectItem>
                                    <SelectItem value="neutral">Neutral</SelectItem>
                                    <SelectItem value="mixed">Mixed</SelectItem>
                                    <SelectItem value="negative">Negative</SelectItem>
                                </SelectContent>
                            </Select>

                            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                                <SelectTrigger className="w-[140px]">
                                    <SelectValue placeholder="Sort" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="newest">Newest First</SelectItem>
                                    <SelectItem value="oldest">Oldest First</SelectItem>
                                    <SelectItem value="duration">Longest</SelectItem>
                                    <SelectItem value="title">Title (A–Z)</SelectItem>
                                </SelectContent>
                            </Select>

                            <div className="flex border rounded-md overflow-hidden">
                                <Button
                                    variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                                    size="icon"
                                    className="rounded-none h-9 w-9"
                                    onClick={() => setViewMode('grid')}
                                    aria-label="Grid view"
                                >
                                    <LayoutGrid className="h-4 w-4" />
                                </Button>
                                <Button
                                    variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                                    size="icon"
                                    className="rounded-none h-9 w-9"
                                    onClick={() => setViewMode('list')}
                                    aria-label="List view"
                                >
                                    <List className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Results */}
            {isLoading && meetings.length === 0 ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <Card key={i} className="h-48 animate-pulse bg-muted/40" />
                    ))}
                </div>
            ) : filteredMeetings.length === 0 ? (
                <Card>
                    <CardContent className="text-center py-16 text-muted-foreground">
                        <FileText className="h-12 w-12 mx-auto mb-4 opacity-40" />
                        <h3 className="text-lg font-semibold text-foreground mb-1">
                            {meetings.length === 0 ? 'No meetings yet' : 'No matching meetings'}
                        </h3>
                        <p className="text-sm mb-4">
                            {meetings.length === 0
                                ? 'Start a live recording, upload audio, or paste a transcript to generate AI insights.'
                                : 'Try adjusting your search or filter criteria.'}
                        </p>
                        {meetings.length === 0 && (
                            <Button onClick={() => navigate('/meetings/new')}>
                                <Mic className="h-4 w-4 mr-2" />
                                Record First Meeting
                            </Button>
                        )}
                    </CardContent>
                </Card>
            ) : viewMode === 'grid' ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {filteredMeetings.map((meeting) => {
                        const { total, done } = getActionStats(meeting);
                        const topics = meeting.metadata?.ai_analysis?.topics || [];
                        const execSummary = meeting.metadata?.ai_analysis?.summary?.executive;

                        return (
                            <Card
                                key={meeting.id}
                                onClick={() => navigate(`/meeting/${meeting.id}`)}
                                className="group cursor-pointer hover:shadow-md hover:border-primary/40 transition-all flex flex-col justify-between"
                            >
                                <CardHeader className="pb-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <CardTitle className="text-base font-semibold line-clamp-1 group-hover:text-primary transition-colors">
                                            {meeting.title}
                                        </CardTitle>
                                        <ArrowUpRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-1">
                                        <span className="flex items-center gap-1">
                                            <Calendar className="h-3 w-3" />
                                            {format(new Date(meeting.created_at), 'MMM d, yyyy')}
                                        </span>
                                        <span>•</span>
                                        <span className="flex items-center gap-1">
                                            <Clock className="h-3 w-3" />
                                            {formatDuration(meeting.duration || 0)}
                                        </span>
                                    </div>
                                </CardHeader>

                                <CardContent className="space-y-3 pt-0">
                                    <p className="text-xs text-muted-foreground line-clamp-2 min-h-[2rem]">
                                        {execSummary || 'No AI summary generated yet.'}
                                    </p>

                                    {topics.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {topics.slice(0, 3).map((t, idx: number) => (
                                                <Badge key={idx} variant="secondary" className="text-[11px] font-normal">
                                                    #{typeof t === 'string' ? t : t.name}
                                                </Badge>
                                            ))}
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between pt-2 border-t">
                                        <div className="flex items-center gap-2">
                                            <AIStatusBadge status={meeting.status || 'pending'} />
                                            <Badge variant="outline" className="gap-1 text-[11px] capitalize">
                                                {getVisibilityIcon(meeting.visibility)}
                                                {meeting.visibility || 'private'}
                                            </Badge>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            {total > 0 && (
                                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                                    <CheckSquare className="h-3 w-3" />
                                                    {done}/{total}
                                                </span>
                                            )}
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setMeetingToDelete(meeting);
                                                }}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            ) : (
                <Card>
                    <CardContent className="divide-y p-0">
                        {filteredMeetings.map((meeting) => {
                            const { total, done } = getActionStats(meeting);
                            return (
                                <div
                                    key={meeting.id}
                                    onClick={() => navigate(`/meeting/${meeting.id}`)}
                                    className="flex items-center justify-between p-4 hover:bg-muted/50 cursor-pointer transition-colors gap-4"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <h3 className="font-medium truncate">{meeting.title}</h3>
                                            <Badge variant="outline" className="gap-1 text-[11px] capitalize shrink-0">
                                                {getVisibilityIcon(meeting.visibility)}
                                                {meeting.visibility || 'private'}
                                            </Badge>
                                        </div>
                                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                                            {meeting.metadata?.ai_analysis?.summary?.executive || 'No summary yet'}
                                        </p>
                                    </div>

                                    <div className="hidden sm:flex items-center gap-4 text-xs text-muted-foreground shrink-0">
                                        <span>{format(new Date(meeting.created_at), 'MMM d, yyyy')}</span>
                                        <span className="flex items-center gap-1">
                                            <Clock className="h-3 w-3" />
                                            {formatDuration(meeting.duration || 0)}
                                        </span>
                                        {total > 0 && (
                                            <span className="flex items-center gap-1">
                                                <CheckSquare className="h-3 w-3" />
                                                {done}/{total}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <AIStatusBadge status={meeting.status || 'pending'} />
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setMeetingToDelete(meeting);
                                            }}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}

            <ConfirmDialog
                open={!!meetingToDelete}
                onOpenChange={(open) => !open && setMeetingToDelete(null)}
                onConfirm={handleDelete}
                title="Delete Meeting"
                description={`Are you sure you want to delete "${meetingToDelete?.title}"? This action cannot be undone.`}
            />
        </div>
    );
}
