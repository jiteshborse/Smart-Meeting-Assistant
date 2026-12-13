import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Checkbox } from '../components/ui/checkbox';
import {
    Mic,
    Calendar,
    Users,
    FileText,
    Clock,
    ChevronRight,
    CheckCircle2,
    TrendingUp,
    Sparkles,
    ListTodo,
    FolderKanban
} from 'lucide-react';
import { useMeetingStore } from '../stores/meetingStore';
import { useCalendarStore } from '../stores/calendarStore';
import { useAuthStore } from '../stores/authStore';
import { formatDistanceToNow, format } from 'date-fns';
import { formatDuration } from '../lib/utils';
import { AIStatusBadge } from '../components/meeting/AIStatusBadge';
import { useToast } from '../components/ui/use-toast';
import type { ActionItem } from '../types/database';

export default function Dashboard() {
    const navigate = useNavigate();
    const { toast } = useToast();
    const { user } = useAuthStore();
    const { meetings, fetchMeetings, updateActionItems, isLoading } = useMeetingStore();
    const { events, isConnected, checkConnection, fetchEvents } = useCalendarStore();

    useEffect(() => {
        fetchMeetings();
        checkConnection();
    }, [fetchMeetings, checkConnection]);

    useEffect(() => {
        if (isConnected && events.length === 0) {
            fetchEvents(5);
        }
    }, [isConnected, events.length, fetchEvents]);

    const stats = useMemo(() => {
        const totalMeetings = meetings.length;
        const totalDuration = meetings.reduce((acc, m) => acc + (m.duration || 0), 0);

        let totalActions = 0;
        let completedActions = 0;
        let sentimentSum = 0;
        let sentimentCount = 0;

        meetings.forEach((m) => {
            const persisted = m.metadata?.action_items;
            const aiFallback = m.metadata?.ai_analysis?.actionItems;
            if (persisted && persisted.length > 0) {
                totalActions += persisted.length;
                completedActions += persisted.filter((i) => i.status === 'completed').length;
            } else if (aiFallback) {
                totalActions += aiFallback.length;
            }

            const score = m.metadata?.ai_analysis?.sentiment?.score;
            if (typeof score === 'number') {
                sentimentSum += score;
                sentimentCount++;
            }
        });

        const completionRate = totalActions > 0 ? Math.round((completedActions / totalActions) * 100) : 0;
        const avgSentiment = sentimentCount > 0
            ? Math.round(((sentimentSum / sentimentCount + 1) / 2) * 100)
            : null;

        return { totalMeetings, totalDuration, totalActions, completedActions, completionRate, avgSentiment };
    }, [meetings]);

    const pendingActionItems = useMemo(() => {
        const list: { meetingId: string; meetingTitle: string; item: ActionItem; allItems: ActionItem[] }[] = [];
        for (const m of meetings) {
            const items: ActionItem[] = m.metadata?.action_items ||
                (m.metadata?.ai_analysis?.actionItems || []).map((a, idx: number) => ({
                    id: `action-${idx}`,
                    description: a.description,
                    assignee: a.assignee,
                    due_date: a.dueDate,
                    priority: a.priority,
                    status: 'pending' as const
                }));

            items.forEach((item) => {
                if (item.status !== 'completed') {
                    list.push({ meetingId: m.id, meetingTitle: m.title, item, allItems: items });
                }
            });
        }
        return list.slice(0, 6);
    }, [meetings]);

    const handleToggleAction = async (entry: typeof pendingActionItems[number]) => {
        try {
            const updated = entry.allItems.map((it) =>
                it.id === entry.item.id ? { ...it, status: 'completed' as const } : it
            );
            await updateActionItems(entry.meetingId, updated);
            toast({ title: 'Action item completed' });
        } catch {
            toast({ title: 'Error', description: 'Could not update action item', variant: 'destructive' });
        }
    };

    const greetingName = user?.user_metadata?.full_name?.split(' ')[0] || 'there';

    return (
        <div className="space-y-8 container max-w-6xl mx-auto py-4">
            {/* Welcome Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Welcome back, {greetingName}!</h1>
                    <p className="text-muted-foreground mt-1">
                        Record conversations, extract decisions, and track follow-ups in one place.
                    </p>
                </div>
                <Button size="lg" onClick={() => navigate('/meetings/new')} className="shadow-sm">
                    <Mic className="mr-2 h-4 w-4" />
                    Start New Meeting
                </Button>
            </div>

            {/* KPI Metrics */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Meetings</p>
                            <p className="text-2xl font-bold mt-1">{stats.totalMeetings}</p>
                        </div>
                        <div className="h-10 w-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                            <FileText className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Time Recorded</p>
                            <p className="text-2xl font-bold mt-1">{formatDuration(stats.totalDuration)}</p>
                        </div>
                        <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                            <Clock className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Tasks Completed</p>
                            <p className="text-2xl font-bold mt-1">
                                {stats.totalActions > 0 ? `${stats.completionRate}%` : '—'}
                            </p>
                            {stats.totalActions > 0 && (
                                <p className="text-xs text-muted-foreground">
                                    {stats.completedActions} of {stats.totalActions} items
                                </p>
                            )}
                        </div>
                        <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                            <CheckCircle2 className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Avg. Sentiment</p>
                            <p className="text-2xl font-bold mt-1">
                                {stats.avgSentiment !== null ? `${stats.avgSentiment}%` : '—'}
                            </p>
                        </div>
                        <div className="h-10 w-10 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                            <TrendingUp className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Quick actions */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Card
                    className="group hover:shadow-md hover:border-primary/40 transition-all cursor-pointer"
                    onClick={() => navigate('/meetings/new')}
                >
                    <CardHeader className="pb-4">
                        <div className="h-10 w-10 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                            <Mic className="h-5 w-5" />
                        </div>
                        <CardTitle className="text-base">New Recording</CardTitle>
                        <CardDescription>Record live, upload audio, or paste transcript</CardDescription>
                    </CardHeader>
                </Card>

                <Card
                    className="group hover:shadow-md hover:border-primary/40 transition-all cursor-pointer"
                    onClick={() => navigate('/meetings')}
                >
                    <CardHeader className="pb-4">
                        <div className="h-10 w-10 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                            <FolderKanban className="h-5 w-5" />
                        </div>
                        <CardTitle className="text-base">Meetings Library</CardTitle>
                        <CardDescription>Filter and search all your meetings</CardDescription>
                    </CardHeader>
                </Card>

                <Card
                    className="group hover:shadow-md hover:border-primary/40 transition-all cursor-pointer"
                    onClick={() => navigate('/calendar')}
                >
                    <CardHeader className="pb-4">
                        <div className="h-10 w-10 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                            <Calendar className="h-5 w-5" />
                        </div>
                        <CardTitle className="text-base">Calendar Sync</CardTitle>
                        <CardDescription>
                            {isConnected ? `${events.length} upcoming events` : 'Connect Google Calendar'}
                        </CardDescription>
                    </CardHeader>
                </Card>

                <Card
                    className="group hover:shadow-md hover:border-primary/40 transition-all cursor-pointer"
                    onClick={() => navigate('/settings?tab=team')}
                >
                    <CardHeader className="pb-4">
                        <div className="h-10 w-10 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                            <Users className="h-5 w-5" />
                        </div>
                        <CardTitle className="text-base">Team & Workspaces</CardTitle>
                        <CardDescription>Invite members and manage access</CardDescription>
                    </CardHeader>
                </Card>
            </div>

            {/* Main Grid: Recent Meetings + Pending Action Items */}
            <div className="grid gap-6 lg:grid-cols-3">
                {/* Recent Meetings */}
                <Card className="lg:col-span-2">
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle>Recent Meetings</CardTitle>
                            <CardDescription>Your latest recorded and analyzed sessions</CardDescription>
                        </div>
                        {meetings.length > 0 && (
                            <Button variant="ghost" size="sm" onClick={() => navigate('/meetings')}>
                                View all
                                <ChevronRight className="h-4 w-4 ml-1" />
                            </Button>
                        )}
                    </CardHeader>
                    <CardContent>
                        {isLoading && meetings.length === 0 ? (
                            <div className="space-y-3">
                                {[1, 2, 3].map((i) => (
                                    <div key={i} className="h-16 rounded-lg bg-muted/50 animate-pulse" />
                                ))}
                            </div>
                        ) : meetings.length > 0 ? (
                            <div className="space-y-2">
                                {meetings.slice(0, 5).map((meeting) => (
                                    <div
                                        key={meeting.id}
                                        className="flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-border hover:bg-muted/50 cursor-pointer transition-all"
                                        onClick={() => navigate(`/meeting/${meeting.id}`)}
                                    >
                                        <div className="min-w-0 pr-4">
                                            <h3 className="font-medium truncate">{meeting.title}</h3>
                                            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                                                <span>{formatDistanceToNow(new Date(meeting.created_at), { addSuffix: true })}</span>
                                                <span>•</span>
                                                <div className="flex items-center">
                                                    <Clock className="h-3 w-3 mr-1" />
                                                    {formatDuration(meeting.duration || 0)}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <AIStatusBadge status={meeting.status || 'pending'} />
                                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-center py-10 text-muted-foreground">
                                <Sparkles className="h-12 w-12 mx-auto mb-4 opacity-40" />
                                <p className="font-medium text-foreground">No meetings yet</p>
                                <p className="text-sm mt-1">Record a meeting or upload audio to generate AI summaries.</p>
                                <Button
                                    className="mt-4"
                                    onClick={() => navigate('/meetings/new')}
                                >
                                    <Mic className="mr-2 h-4 w-4" />
                                    Start Recording
                                </Button>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Pending Action Items */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <ListTodo className="h-5 w-5 text-primary" />
                            Open Action Items
                        </CardTitle>
                        <CardDescription>Tasks extracted across your meetings</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {pendingActionItems.length === 0 ? (
                            <div className="text-center py-8 text-muted-foreground">
                                <CheckCircle2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                                <p className="text-sm">All caught up! No pending action items.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {pendingActionItems.map((entry) => (
                                    <div
                                        key={`${entry.meetingId}-${entry.item.id}`}
                                        className="flex items-start gap-2.5 p-2.5 rounded-lg border bg-card/50"
                                    >
                                        <Checkbox
                                            checked={false}
                                            onCheckedChange={() => handleToggleAction(entry)}
                                            className="mt-0.5"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm leading-snug line-clamp-2">{entry.item.description}</p>
                                            <div className="flex items-center justify-between mt-1.5 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => navigate(`/meeting/${entry.meetingId}`)}
                                                    className="text-xs text-primary hover:underline truncate"
                                                >
                                                    {entry.meetingTitle}
                                                </button>
                                                <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                                                    {entry.item.priority}
                                                </Badge>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {isConnected && events.length > 0 && (
                            <div className="mt-6 pt-4 border-t">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                        Next on Calendar
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => navigate('/calendar')}
                                        className="text-xs text-primary hover:underline"
                                    >
                                        Open
                                    </button>
                                </div>
                                <div className="p-2.5 rounded-lg bg-muted/50 text-xs space-y-1">
                                    <p className="font-medium truncate">{events[0].summary}</p>
                                    <p className="text-muted-foreground">
                                        {format(new Date(events[0].start), 'EEE, MMM d · h:mm a')}
                                    </p>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
