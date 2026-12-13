import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { ScrollArea } from '../components/ui/scroll-area';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { useMeetingStore } from '../stores/meetingStore';
import type { ActionItem } from '../types/database';
import { ActionItems } from '../components/meeting/ActionItems';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Checkbox } from '../components/ui/checkbox';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Decisions } from '../components/meeting/Decisions';
import { Topics } from '../components/meeting/Topics';
import { SentimentMeter } from '../components/meeting/SentimentMeter';
import { SummaryTabs } from '../components/meeting/SummaryTabs';
import { AIProcessingAnimation } from '../components/meeting/AIProcessingAnimation';
import { AIStatusBadge } from '../components/meeting/AIStatusBadge';
import { WaveformPlayer } from '../components/meeting/WaveformPlayer';
import { MeetingChat } from '../components/meeting/MeetingChat';
import { useToast } from '../components/ui/use-toast';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '../components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../components/ui/select';
import {
    ArrowLeft,
    Download,
    Trash2,
    Clock,
    FileText,
    Mic,
    Calendar,
    Brain,
    Repeat,
    Share2,
    Copy,
    Edit3,
    Check,
    X,
    Users,
    Sparkles
} from 'lucide-react';
import { formatDuration } from '../lib/utils';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { autoScheduler } from '../services/autoScheduler';
import { CommentSection } from '../components/comments/CommentSection';
import { useJobStatus } from '../hooks/useJobStatus';
import { Progress } from '../components/ui/progress';
import { ShareMeetingDialog } from '../components/sharing/ShareMeetingDialog';
import { LoadingSpinner } from '../components/ui/loading-spinner';

interface TranscriptSegment {
    id: string;
    speaker: string;
    text: string;
    timestamp: number;
    timestampOffset?: number;
    isFinal: boolean;
}

export const MeetingDetail: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [actionItems, setActionItems] = useState<ActionItem[]>([]);
    const navigate = useNavigate();
    const { toast } = useToast();

    const {
        meetings,
        currentMeeting,
        setCurrentMeeting,
        fetchMeetingById,
        updateMeeting,
        updateActionItems,
        updateTranscript,
        deleteMeeting,
        fetchMeetings,
        isLoading,
        getAudioUrl,
        analyzeMeeting
    } = useMeetingStore();

    const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
    const audioRef = useRef<HTMLAudioElement>(null);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [seekSeconds, setSeekSeconds] = useState<number | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [notFound, setNotFound] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [jobId] = useState<string | null>(null);
    const { status: jobStatus } = useJobStatus(jobId);

    // Inline editing states
    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const [titleDraft, setTitleDraft] = useState('');
    const [editingSegId, setEditingSegId] = useState<string | null>(null);
    const [segDraft, setSegDraft] = useState('');
    const [showSpeakerDialog, setShowSpeakerDialog] = useState(false);
    const [speakerRenames, setSpeakerRenames] = useState<Record<string, string>>({});

    const [exportOptions, setExportOptions] = useState({
        format: 'pdf' as 'pdf' | 'txt' | 'md' | 'json',
        includeTranscript: true,
        includeSummary: true,
        includeActionItems: true,
        includeComments: true
    });
    const [showScheduleDialog, setShowScheduleDialog] = useState(false);
    const [showShareDialog, setShowShareDialog] = useState(false);
    const [scheduleForm, setScheduleForm] = useState({
        frequency: 'weekly' as 'daily' | 'weekly' | 'monthly',
        dayOfWeek: new Date().getDay(),
        dayOfMonth: new Date().getDate(),
        time: '10:00',
        duration: 60,
        attendees: ''
    });

    // Load meeting by ID (supports direct page refresh and shared meetings)
    useEffect(() => {
        if (!id) return;
        const localMatch = meetings.find(m => m.id === id);
        if (localMatch) {
            setCurrentMeeting(localMatch);
            setNotFound(false);
        } else {
            fetchMeetingById(id).then((fetched) => {
                if (!fetched) setNotFound(true);
            });
        }
    }, [id, meetings, setCurrentMeeting, fetchMeetingById]);

    // Sync local transcript & action items from currentMeeting
    useEffect(() => {
        if (!currentMeeting) return;
        setTitleDraft(currentMeeting.title);

        if (Array.isArray(currentMeeting.metadata?.transcript)) {
            setTranscript(currentMeeting.metadata.transcript as TranscriptSegment[]);
        } else {
            setTranscript([]);
        }

        if (Array.isArray(currentMeeting.metadata?.action_items) && currentMeeting.metadata.action_items.length > 0) {
            setActionItems(currentMeeting.metadata.action_items);
        } else if (currentMeeting.metadata?.ai_analysis?.actionItems) {
            const transformed: ActionItem[] = currentMeeting.metadata.ai_analysis.actionItems.map(
                (item, index) => ({
                    id: `action-${index}`,
                    description: item.description,
                    assignee: item.assignee,
                    due_date: item.dueDate,
                    priority: item.priority,
                    status: 'pending' as const,
                })
            );
            setActionItems(transformed);
        } else {
            setActionItems([]);
        }
    }, [currentMeeting]);

    // Poll while meeting is processing
    useEffect(() => {
        if (currentMeeting?.status === 'processing' && id) {
            const interval = setInterval(async () => {
                const updated = await fetchMeetingById(id);
                if (updated && updated.status !== 'processing') {
                    clearInterval(interval);
                }
            }, 3000);
            return () => clearInterval(interval);
        }
    }, [currentMeeting?.status, id, fetchMeetingById]);

    // Load signed audio URL
    useEffect(() => {
        const loadAudio = async () => {
            if (currentMeeting?.id) {
                const url = await getAudioUrl(currentMeeting.id, currentMeeting.metadata?.audio_path);
                if (url) setAudioUrl(url);
            }
        };
        loadAudio();
    }, [currentMeeting?.id, currentMeeting?.metadata?.audio_path, getAudioUrl]);

    const handleSaveTitle = async () => {
        if (!currentMeeting || !titleDraft.trim()) return;
        try {
            await updateMeeting(currentMeeting.id, { title: titleDraft.trim() });
            setIsEditingTitle(false);
            toast({ title: 'Title updated' });
        } catch {
            toast({ title: 'Error', description: 'Failed to update title', variant: 'destructive' });
        }
    };

    const handleActionItemStatus = async (itemId: string, status: string) => {
        if (!currentMeeting) return;
        const updated = actionItems.map(item =>
            item.id === itemId ? { ...item, status: status as ActionItem['status'] } : item
        );
        setActionItems(updated);
        try {
            await updateActionItems(currentMeeting.id, updated);
        } catch {
            toast({ title: 'Error', description: 'Failed to save action item', variant: 'destructive' });
        }
    };

    const handleAddActionItem = async (newItem: Omit<ActionItem, 'id'>) => {
        if (!currentMeeting) return;
        const itemWithId: ActionItem = { ...newItem, id: `action-${Date.now()}` };
        const updated = [...actionItems, itemWithId];
        setActionItems(updated);
        try {
            await updateActionItems(currentMeeting.id, updated);
            toast({ title: 'Action item added' });
        } catch {
            toast({ title: 'Error', description: 'Failed to add action item', variant: 'destructive' });
        }
    };

    const handleDeleteActionItem = async (itemId: string) => {
        if (!currentMeeting) return;
        const updated = actionItems.filter(item => item.id !== itemId);
        setActionItems(updated);
        try {
            await updateActionItems(currentMeeting.id, updated);
            toast({ title: 'Action item removed' });
        } catch {
            toast({ title: 'Error', description: 'Failed to delete action item', variant: 'destructive' });
        }
    };

    const handleSaveSegmentEdit = async (segId: string) => {
        if (!currentMeeting) return;
        const updated = transcript.map(s => s.id === segId ? { ...s, text: segDraft } : s);
        setTranscript(updated);
        setEditingSegId(null);
        try {
            await updateTranscript(currentMeeting.id, updated);
            toast({ title: 'Transcript updated' });
        } catch {
            toast({ title: 'Error', description: 'Failed to save transcript edit', variant: 'destructive' });
        }
    };

    const handleApplySpeakerRenames = async () => {
        if (!currentMeeting) return;
        const updated = transcript.map(s => ({
            ...s,
            speaker: speakerRenames[s.speaker]?.trim() || s.speaker,
        }));
        setTranscript(updated);
        setShowSpeakerDialog(false);
        try {
            await updateTranscript(currentMeeting.id, updated);
            toast({ title: 'Speakers renamed' });
        } catch {
            toast({ title: 'Error', description: 'Failed to rename speakers', variant: 'destructive' });
        }
    };

    const handleAnalyze = async () => {
        if (!currentMeeting || !transcript.length) return;
        setIsAnalyzing(true);
        try {
            const transcriptText = transcript.map(t => `${t.speaker}: ${t.text}`).join('\n');
            await analyzeMeeting(currentMeeting.id, transcriptText);
            toast({
                title: 'Analysis Complete',
                description: 'AI insights have been generated successfully.'
            });
        } catch (error: any) {
            toast({
                title: 'Analysis Failed',
                description: error?.message || 'Failed to generate AI insights.',
                variant: 'destructive'
            });
        } finally {
            setIsAnalyzing(false);
        }
    };

    const handleCopySummary = () => {
        const summary = currentMeeting?.metadata?.ai_analysis?.summary;
        if (!summary) return;
        const text = `${currentMeeting.title}\n\nExecutive Summary:\n${summary.executive}\n\nKey Points:\n${summary.bulletPoints.map(p => `• ${p}`).join('\n')}`;
        navigator.clipboard.writeText(text);
        toast({ title: 'Summary copied to clipboard' });
    };

    const handleDelete = async () => {
        if (!id) return;
        setIsDeleting(true);
        try {
            await deleteMeeting(id);
            toast({ title: 'Meeting deleted', description: 'The meeting has been permanently deleted.' });
            navigate('/meetings');
        } catch {
            toast({ title: 'Error', description: 'Failed to delete meeting.', variant: 'destructive' });
        } finally {
            setIsDeleting(false);
        }
    };

    const handleDownloadTranscript = () => {
        if (!currentMeeting) return;
        const transcriptText = transcript.map(seg => `[${seg.speaker}]: ${seg.text}`).join('\n\n');
        const blob = new Blob([transcriptText], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${currentMeeting.title || 'meeting'}-transcript.txt`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleExport = async (format: 'pdf' | 'txt' | 'md' | 'json') => {
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const response = await fetch(
                `${import.meta.env.VITE_API_URL}/api/export/meetings/${id}/export`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${session?.access_token}`
                    },
                    body: JSON.stringify({ ...exportOptions, format })
                }
            );

            if (!response.ok) throw new Error('Export failed');

            const contentDisposition = response.headers.get('Content-Disposition');
            const filename = contentDisposition?.match(/filename="(.+)"/)?.[1] || `meeting.${format}`;

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            window.URL.revokeObjectURL(url);

            toast({ title: 'Exported', description: `Meeting exported as ${format.toUpperCase()}` });
        } catch {
            toast({ title: 'Error', description: 'Failed to export meeting', variant: 'destructive' });
        }
    };

    const uniqueSpeakers = Array.from(new Set(transcript.map(s => s.speaker)));

    if (notFound) {
        return (
            <div className="container max-w-3xl mx-auto py-16 text-center space-y-4">
                <FileText className="h-14 w-14 mx-auto text-muted-foreground opacity-50" />
                <h2 className="text-2xl font-bold">Meeting Not Found</h2>
                <p className="text-muted-foreground">This meeting may have been deleted or you do not have access.</p>
                <Button onClick={() => navigate('/meetings')}>Back to Meetings</Button>
            </div>
        );
    }

    if (!currentMeeting || (isLoading && currentMeeting.id !== id)) {
        return (
            <div className="min-h-[60vh] flex items-center justify-center">
                <LoadingSpinner />
            </div>
        );
    }

    return (
        <div className="container max-w-6xl mx-auto py-4">
            {/* Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
                <div className="flex items-start gap-3">
                    <Button variant="ghost" size="icon" onClick={() => navigate('/meetings')} className="mt-1">
                        <ArrowLeft className="h-5 w-5" />
                    </Button>
                    <div>
                        {isEditingTitle ? (
                            <div className="flex items-center gap-2">
                                <Input
                                    value={titleDraft}
                                    onChange={(e) => setTitleDraft(e.target.value)}
                                    className="text-xl font-bold h-9 w-72"
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveTitle();
                                        if (e.key === 'Escape') setIsEditingTitle(false);
                                    }}
                                />
                                <Button size="icon" variant="ghost" onClick={handleSaveTitle}><Check className="h-4 w-4 text-green-600" /></Button>
                                <Button size="icon" variant="ghost" onClick={() => setIsEditingTitle(false)}><X className="h-4 w-4" /></Button>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2 group">
                                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{currentMeeting.title}</h1>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
                                    onClick={() => setIsEditingTitle(true)}
                                    title="Rename meeting"
                                >
                                    <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3 mt-2 text-sm text-muted-foreground">
                            <div className="flex items-center gap-1">
                                <Calendar className="h-4 w-4" />
                                <span>
                                    {new Date(currentMeeting.created_at).toLocaleDateString('en-US', {
                                        weekday: 'short',
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric'
                                    })}
                                </span>
                            </div>
                            <div className="flex items-center gap-1">
                                <Clock className="h-4 w-4" />
                                <span>{formatDuration(currentMeeting.duration || 0)}</span>
                            </div>
                            <AIStatusBadge status={(currentMeeting.status as any) || 'pending'} />
                            {currentMeeting.metadata?.word_count ? (
                                <Badge variant="outline" className="text-xs">
                                    {currentMeeting.metadata.word_count} words
                                </Badge>
                            ) : null}
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap gap-2">
                    {transcript.length > 0 && (
                        <Button
                            onClick={handleAnalyze}
                            disabled={isAnalyzing}
                            variant={currentMeeting.metadata?.ai_analysis ? 'outline' : 'default'}
                        >
                            <Brain className="mr-2 h-4 w-4" />
                            {isAnalyzing ? 'Analyzing...' : currentMeeting.metadata?.ai_analysis ? 'Re-analyze' : 'Generate Insights'}
                        </Button>
                    )}

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline">
                                <Download className="h-4 w-4 mr-2" />
                                Export
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64">
                            <DropdownMenuLabel>Export Options</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <div className="p-2 space-y-2">
                                <div className="flex items-center space-x-2">
                                    <Checkbox
                                        id="export-summary"
                                        checked={exportOptions.includeSummary}
                                        onCheckedChange={(checked) => setExportOptions(prev => ({ ...prev, includeSummary: !!checked }))}
                                    />
                                    <label htmlFor="export-summary" className="text-sm">Include Summary</label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Checkbox
                                        id="export-actions"
                                        checked={exportOptions.includeActionItems}
                                        onCheckedChange={(checked) => setExportOptions(prev => ({ ...prev, includeActionItems: !!checked }))}
                                    />
                                    <label htmlFor="export-actions" className="text-sm">Include Action Items</label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Checkbox
                                        id="export-transcript"
                                        checked={exportOptions.includeTranscript}
                                        onCheckedChange={(checked) => setExportOptions(prev => ({ ...prev, includeTranscript: !!checked }))}
                                    />
                                    <label htmlFor="export-transcript" className="text-sm">Include Transcript</label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Checkbox
                                        id="export-comments"
                                        checked={exportOptions.includeComments}
                                        onCheckedChange={(checked) => setExportOptions(prev => ({ ...prev, includeComments: !!checked }))}
                                    />
                                    <label htmlFor="export-comments" className="text-sm">Include Comments</label>
                                </div>
                            </div>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleExport('pdf')}>Export as PDF</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleExport('md')}>Export as Markdown (.md)</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleExport('txt')}>Export as Text (.txt)</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleExport('json')}>Export as JSON</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={handleDownloadTranscript}>Download Raw Transcript</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <Button variant="outline" onClick={() => setShowShareDialog(true)}>
                        <Share2 className="mr-2 h-4 w-4" />
                        Share
                    </Button>
                    <Button variant="outline" onClick={() => setShowScheduleDialog(true)}>
                        <Repeat className="mr-2 h-4 w-4" />
                        Recurring
                    </Button>
                    <Button variant="destructive" onClick={() => setShowDeleteConfirm(true)} disabled={isDeleting}>
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            {/* AI Analysis Progress */}
            {currentMeeting.status === 'processing' && jobStatus && (
                <Card className="mb-6">
                    <CardContent className="pt-6">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium">AI Analysis Progress</span>
                                <span className="text-sm text-muted-foreground">{jobStatus.progress}%</span>
                            </div>
                            <Progress value={typeof jobStatus.progress === 'number' ? jobStatus.progress : 0} className="h-2" />
                            <p className="text-xs text-muted-foreground">
                                Status: {jobStatus.state}
                                {jobStatus.failedReason && ` - ${jobStatus.failedReason}`}
                            </p>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Waveform Audio Player */}
            {audioUrl && (
                <Card className="mb-6">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-base flex items-center gap-2">
                            <Mic className="h-4 w-4 text-primary" />
                            Recording Playback
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <WaveformPlayer
                            audioUrl={audioUrl}
                            seekToSeconds={seekSeconds}
                            audioRef={audioRef}
                        />
                    </CardContent>
                </Card>
            )}

            {/* AI Processing Animation */}
            {currentMeeting.status === 'processing' && !currentMeeting.metadata?.ai_analysis && (
                <div className="mb-6">
                    <AIProcessingAnimation />
                </div>
            )}

            {/* 6-Tab Layout */}
            <Tabs defaultValue={currentMeeting.metadata?.ai_analysis ? 'summary' : 'transcript'} className="w-full">
                <TabsList className="grid w-full grid-cols-3 sm:grid-cols-6 mb-4">
                    <TabsTrigger value="summary">Summary</TabsTrigger>
                    <TabsTrigger value="transcript">Transcript</TabsTrigger>
                    <TabsTrigger value="actions">Actions ({actionItems.length})</TabsTrigger>
                    <TabsTrigger value="insights">Insights</TabsTrigger>
                    <TabsTrigger value="chat" className="gap-1">
                        <Sparkles className="h-3.5 w-3.5" />
                        Ask AI
                    </TabsTrigger>
                    <TabsTrigger value="comments">Comments</TabsTrigger>
                </TabsList>

                <TabsContent value="summary" className="space-y-4">
                    {currentMeeting.metadata?.ai_analysis?.summary ? (
                        <>
                            <div className="flex justify-end">
                                <Button variant="outline" size="sm" onClick={handleCopySummary}>
                                    <Copy className="h-3.5 w-3.5 mr-1.5" />
                                    Copy Summary
                                </Button>
                            </div>
                            <SummaryTabs summary={currentMeeting.metadata.ai_analysis.summary} />
                        </>
                    ) : (
                        <Card>
                            <CardContent className="text-center py-12 text-muted-foreground">
                                <Brain className="h-12 w-12 mx-auto mb-4 opacity-50" />
                                <p>No summary yet. Run AI analysis to generate.</p>
                                <Button
                                    variant="link"
                                    onClick={handleAnalyze}
                                    disabled={isAnalyzing || transcript.length === 0}
                                >
                                    Generate now
                                </Button>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>

                <TabsContent value="transcript">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between gap-2">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <FileText className="h-5 w-5" />
                                Full Transcript
                                <Badge variant="outline" className="ml-1">
                                    {transcript.length} segments
                                </Badge>
                            </CardTitle>
                            {uniqueSpeakers.length > 0 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        const initial: Record<string, string> = {};
                                        uniqueSpeakers.forEach(s => { initial[s] = s; });
                                        setSpeakerRenames(initial);
                                        setShowSpeakerDialog(true);
                                    }}
                                >
                                    <Users className="h-3.5 w-3.5 mr-1.5" />
                                    Rename Speakers
                                </Button>
                            )}
                        </CardHeader>
                        <CardContent>
                            {transcript.length === 0 ? (
                                <div className="text-center py-12 text-muted-foreground">
                                    <p>No transcript segments recorded for this meeting.</p>
                                </div>
                            ) : (
                                <ScrollArea className="h-[500px] pr-4">
                                    <div className="space-y-4">
                                        {transcript.map((segment, index) => (
                                            <div key={segment.id || index} className="group p-3 rounded-lg hover:bg-muted/40 transition-colors">
                                                <div className="flex items-center justify-between gap-2 mb-1">
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant="secondary">{segment.speaker}</Badge>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (typeof segment.timestampOffset === 'number') {
                                                                    setSeekSeconds(segment.timestampOffset);
                                                                }
                                                            }}
                                                            className="text-xs text-muted-foreground hover:text-primary"
                                                        >
                                                            {typeof segment.timestampOffset === 'number'
                                                                ? formatDuration(Math.floor(segment.timestampOffset))
                                                                : new Date(segment.timestamp).toLocaleTimeString()}
                                                        </button>
                                                    </div>

                                                    {editingSegId !== segment.id && (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                                                            onClick={() => {
                                                                setEditingSegId(segment.id);
                                                                setSegDraft(segment.text);
                                                            }}
                                                        >
                                                            <Edit3 className="h-3 w-3" />
                                                        </Button>
                                                    )}
                                                </div>

                                                {editingSegId === segment.id ? (
                                                    <div className="space-y-2 mt-2">
                                                        <Textarea
                                                            value={segDraft}
                                                            onChange={(e) => setSegDraft(e.target.value)}
                                                            rows={2}
                                                        />
                                                        <div className="flex gap-2">
                                                            <Button size="sm" onClick={() => handleSaveSegmentEdit(segment.id)}>Save</Button>
                                                            <Button size="sm" variant="outline" onClick={() => setEditingSegId(null)}>Cancel</Button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <p className="text-sm leading-relaxed pl-1">{segment.text}</p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </ScrollArea>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="actions">
                    <ActionItems
                        items={actionItems}
                        onStatusChange={handleActionItemStatus}
                        onAdd={handleAddActionItem}
                        onDelete={handleDeleteActionItem}
                    />
                </TabsContent>

                <TabsContent value="insights" className="space-y-6">
                    {currentMeeting.metadata?.ai_analysis ? (
                        <>
                            <SentimentMeter {...currentMeeting.metadata.ai_analysis.sentiment} />
                            <Decisions decisions={currentMeeting.metadata.ai_analysis.decisions || []} />
                            <Topics topics={currentMeeting.metadata.ai_analysis.topics || []} />
                        </>
                    ) : (
                        <Card>
                            <CardContent className="text-center py-12 text-muted-foreground">
                                <Brain className="h-12 w-12 mx-auto mb-4 opacity-50" />
                                <p>No AI insights generated yet.</p>
                                <Button
                                    variant="link"
                                    onClick={handleAnalyze}
                                    disabled={isAnalyzing || transcript.length === 0}
                                >
                                    Generate now
                                </Button>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>

                <TabsContent value="chat">
                    <MeetingChat
                        meetingId={currentMeeting.id}
                        hasTranscript={transcript.length > 0}
                    />
                </TabsContent>

                <TabsContent value="comments">
                    <Card>
                        <CardHeader>
                            <CardTitle>Discussion</CardTitle>
                            <CardDescription>
                                Comment on this meeting and mention teammates with @
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <CommentSection
                                meetingId={id!}
                                audioPlayerRef={audioRef}
                            />
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            <ConfirmDialog
                open={showDeleteConfirm}
                onOpenChange={setShowDeleteConfirm}
                onConfirm={handleDelete}
                title="Delete Meeting"
                description="Are you sure you want to delete this meeting? This action cannot be undone."
            />

            <ShareMeetingDialog
                open={showShareDialog}
                onOpenChange={setShowShareDialog}
                meetingId={currentMeeting.id}
                currentVisibility={currentMeeting.visibility || 'private'}
                currentSharedWith={currentMeeting.shared_with || []}
                onUpdate={() => fetchMeetings()}
            />

            {/* Speaker Rename Dialog */}
            <Dialog open={showSpeakerDialog} onOpenChange={setShowSpeakerDialog}>
                <DialogContent className="sm:max-w-[400px]">
                    <DialogHeader>
                        <DialogTitle>Rename Speakers</DialogTitle>
                        <DialogDescription>
                            Replace generic speaker labels across the entire transcript
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                        {uniqueSpeakers.map((sp) => (
                            <div key={sp} className="grid grid-cols-3 items-center gap-2">
                                <Label className="text-xs text-muted-foreground truncate">{sp}</Label>
                                <Input
                                    className="col-span-2"
                                    value={speakerRenames[sp] ?? sp}
                                    onChange={(e) => setSpeakerRenames(prev => ({ ...prev, [sp]: e.target.value }))}
                                />
                            </div>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setShowSpeakerDialog(false)}>Cancel</Button>
                        <Button onClick={handleApplySpeakerRenames}>Apply Names</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Recurring Schedule Dialog */}
            <Dialog open={showScheduleDialog} onOpenChange={setShowScheduleDialog}>
                <DialogContent className="sm:max-w-[450px]">
                    <DialogHeader>
                        <DialogTitle>Set Recurring Schedule</DialogTitle>
                        <DialogDescription>
                            Automatically schedule this meeting on a recurring basis
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label>Frequency</Label>
                            <Select
                                value={scheduleForm.frequency}
                                onValueChange={(value: 'daily' | 'weekly' | 'monthly') =>
                                    setScheduleForm({ ...scheduleForm, frequency: value })
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="daily">Daily</SelectItem>
                                    <SelectItem value="weekly">Weekly</SelectItem>
                                    <SelectItem value="monthly">Monthly</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {scheduleForm.frequency === 'weekly' && (
                            <div className="space-y-2">
                                <Label>Day of Week</Label>
                                <Select
                                    value={scheduleForm.dayOfWeek.toString()}
                                    onValueChange={(value) =>
                                        setScheduleForm({ ...scheduleForm, dayOfWeek: parseInt(value) })
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="0">Sunday</SelectItem>
                                        <SelectItem value="1">Monday</SelectItem>
                                        <SelectItem value="2">Tuesday</SelectItem>
                                        <SelectItem value="3">Wednesday</SelectItem>
                                        <SelectItem value="4">Thursday</SelectItem>
                                        <SelectItem value="5">Friday</SelectItem>
                                        <SelectItem value="6">Saturday</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {scheduleForm.frequency === 'monthly' && (
                            <div className="space-y-2">
                                <Label>Day of Month</Label>
                                <Input
                                    type="number"
                                    min={1}
                                    max={31}
                                    value={scheduleForm.dayOfMonth}
                                    onChange={(e) =>
                                        setScheduleForm({ ...scheduleForm, dayOfMonth: parseInt(e.target.value) })
                                    }
                                />
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label>Time</Label>
                            <Input
                                type="time"
                                value={scheduleForm.time}
                                onChange={(e) => setScheduleForm({ ...scheduleForm, time: e.target.value })}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>Duration (minutes)</Label>
                            <Select
                                value={scheduleForm.duration.toString()}
                                onValueChange={(value) =>
                                    setScheduleForm({ ...scheduleForm, duration: parseInt(value) })
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="15">15 minutes</SelectItem>
                                    <SelectItem value="30">30 minutes</SelectItem>
                                    <SelectItem value="45">45 minutes</SelectItem>
                                    <SelectItem value="60">1 hour</SelectItem>
                                    <SelectItem value="90">1.5 hours</SelectItem>
                                    <SelectItem value="120">2 hours</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2">
                            <Label>Attendees (comma-separated emails)</Label>
                            <Input
                                value={scheduleForm.attendees}
                                onChange={(e) => setScheduleForm({ ...scheduleForm, attendees: e.target.value })}
                                placeholder="team@company.com, manager@company.com"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setShowScheduleDialog(false)}>Cancel</Button>
                        <Button
                            onClick={() => {
                                autoScheduler.addRule({
                                    meetingId: currentMeeting.id,
                                    frequency: scheduleForm.frequency,
                                    dayOfWeek: scheduleForm.dayOfWeek,
                                    dayOfMonth: scheduleForm.dayOfMonth,
                                    time: scheduleForm.time,
                                    duration: scheduleForm.duration,
                                    attendees: scheduleForm.attendees
                                        .split(',')
                                        .map(e => e.trim())
                                        .filter(Boolean),
                                    enabled: true
                                });
                                toast({
                                    title: 'Recurring Schedule Set',
                                    description: `This meeting will repeat ${scheduleForm.frequency}.`
                                });
                                setShowScheduleDialog(false);
                            }}
                        >
                            <Repeat className="mr-2 h-4 w-4" />
                            Create Schedule
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};
