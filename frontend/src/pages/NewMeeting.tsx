import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Badge } from '../components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../components/ui/select';
import { RecordingInterface } from '../components/recording/RecordingInterface';
import { TranscriptDisplay } from '../components/recording/TranscriptDisplay';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useMeetingStore } from '../stores/meetingStore';
import { useOrganizationStore } from '../stores/organizationStore';
import { useToast } from '../components/ui/use-toast';
import { ArrowLeft, Save, Mic, Upload, FileText, Loader2, Sparkles, Lock, Users, Building2, Globe } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { saveMeetingOffline } from '../lib/db';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import type { MeetingVisibility } from '../types/database';

function parseTranscriptText(rawText: string) {
    const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const base = Date.now();
    return lines.map((line, idx) => {
        const match = line.match(/^\[?([^:\]]{1,30})\]?:\s*(.+)$/);
        return {
            id: `seg-${base}-${idx}`,
            speaker: match ? match[1].trim() : 'Speaker 1',
            text: match ? match[2].trim() : line,
            timestamp: base + idx * 1000,
            isFinal: true,
        };
    });
}

export const NewMeeting: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { toast } = useToast();
    const { isOnline } = useNetworkStatus();
    const { createMeeting, updateMeeting, uploadAudio, transcribeAndAnalyzeAudio, analyzeMeeting, linkToCalendarEvent } = useMeetingStore();
    const { currentOrganization } = useOrganizationStore();
    const fromEvent = location.state?.fromEvent;

    const [captureMode, setCaptureMode] = useState<'record' | 'upload' | 'transcript'>('record');
    const [step, setStep] = useState<'setup' | 'recording' | 'save'>('setup');
    const [meetingTitle, setMeetingTitle] = useState('');
    const [visibility, setVisibility] = useState<MeetingVisibility>('private');
    const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const [uploadedFile, setUploadedFile] = useState<File | null>(null);
    const [pastedTranscript, setPastedTranscript] = useState('');
    const [recordingDuration, setRecordingDuration] = useState(0);
    const [meetingId, setMeetingId] = useState<string | null>(null);
    const [calendarEventId, setCalendarEventId] = useState<string | undefined>(undefined);
    const [calendarMeetLink, setCalendarMeetLink] = useState<string | undefined>(undefined);
    const [isSaving, setIsSaving] = useState(false);

    const {
        transcriptSegments,
        interimTranscript,
        resetTranscript,
        startListening,
        stopListening,
        error: recognitionError
    } = useSpeechRecognition();

    useEffect(() => {
        if (fromEvent) {
            setMeetingTitle(fromEvent.title || fromEvent.summary || '');
            setCalendarEventId(fromEvent.id || undefined);
            setCalendarMeetLink(fromEvent.hangoutLink || undefined);
        }
    }, [fromEvent]);

    useEffect(() => {
        if (recognitionError) {
            toast({
                title: 'Speech Recognition Notice',
                description: recognitionError,
                variant: 'destructive'
            });
        }
    }, [recognitionError, toast]);

    const handleStartRecording = async () => {
        if (!meetingTitle.trim()) {
            toast({
                title: 'Title required',
                description: 'Please enter a meeting title to continue.',
                variant: 'destructive'
            });
            return;
        }

        const meeting = await createMeeting(meetingTitle.trim(), {
            visibility,
            organization_id: visibility === 'organization' ? currentOrganization?.id || null : null,
            status: 'recording',
            metadata: calendarEventId ? { calendar_event_id: calendarEventId, calendar_meet_link: calendarMeetLink, calendar_synced: true } : {},
        });

        if (meeting) {
            setMeetingId(meeting.id);
            setStep('recording');
            startListening();
        }
    };

    const handleRecordingComplete = async (blob: Blob, duration: number) => {
        setAudioBlob(blob);
        setRecordingDuration(duration);
        stopListening();
        setStep('save');
    };

    const handleCancel = () => {
        stopListening();
        resetTranscript();
        navigate('/');
    };

    const handleSaveRecording = async () => {
        if (!meetingId || !audioBlob) return;
        setIsSaving(true);

        try {
            if (isOnline) {
                const uploadRes = await uploadAudio(meetingId, audioBlob);
                const wordCount = transcriptSegments.reduce(
                    (acc, seg) => acc + seg.text.trim().split(/\s+/).filter(Boolean).length,
                    0
                );

                await updateMeeting(meetingId, {
                    duration: recordingDuration,
                    status: 'processing',
                    metadata: {
                        transcript: transcriptSegments,
                        audio_url: uploadRes?.signedUrl,
                        audio_path: uploadRes?.path,
                        audio_size: audioBlob.size,
                        audio_type: audioBlob.type,
                        word_count: wordCount,
                        ...(calendarEventId ? { calendar_event_id: calendarEventId, calendar_meet_link: calendarMeetLink, calendar_synced: true } : {}),
                    }
                });

                if (transcriptSegments.length > 0) {
                    const { data: { session } } = await supabase.auth.getSession();
                    const jobRes = await fetch(`${import.meta.env.VITE_API_URL}/api/jobs/meetings/${meetingId}/analyze`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${session?.access_token}` }
                    });

                    if (!jobRes.ok) {
                        const text = transcriptSegments.map(s => `${s.speaker}: ${s.text}`).join('\n');
                        if (text.trim().length >= 15) {
                            await analyzeMeeting(meetingId, text);
                        }
                    }
                } else if (uploadRes?.path) {
                    // Fallback: transcribe audio directly via Gemini if Web Speech API produced no text
                    await transcribeAndAnalyzeAudio(meetingId, uploadRes.path, audioBlob.type || 'audio/webm');
                }

                toast({
                    title: 'Meeting saved',
                    description: 'AI analysis is running for your recording.'
                });
            } else {
                await saveMeetingOffline(meetingId, meetingTitle, transcriptSegments, audioBlob);
                toast({
                    title: 'Meeting saved offline',
                    description: 'Will sync and analyze when connection is restored.'
                });
            }

            navigate(`/meeting/${meetingId}`);
        } catch (error: any) {
            toast({
                title: 'Error',
                description: error?.message || 'Failed to save meeting. Please try again.',
                variant: 'destructive'
            });
        } finally {
            setIsSaving(false);
        }
    };

    const handleUploadAudioSubmit = async () => {
        if (!meetingTitle.trim() || !uploadedFile) {
            toast({
                title: 'Missing details',
                description: 'Please provide both a meeting title and an audio file.',
                variant: 'destructive'
            });
            return;
        }

        setIsSaving(true);
        try {
            const meeting = await createMeeting(meetingTitle.trim(), {
                visibility,
                organization_id: visibility === 'organization' ? currentOrganization?.id || null : null,
                status: 'processing',
            });
            if (!meeting) throw new Error('Failed to create meeting record');

            if (calendarEventId) {
                await linkToCalendarEvent(meeting.id, calendarEventId, calendarMeetLink);
            }

            const uploadRes = await uploadAudio(meeting.id, uploadedFile, uploadedFile.name);
            if (!uploadRes) throw new Error('Failed to upload audio file');

            await transcribeAndAnalyzeAudio(meeting.id, uploadRes.path, uploadedFile.type || 'audio/webm');

            toast({
                title: 'Audio Transcribed & Analyzed',
                description: 'Your meeting transcript and AI insights are ready!'
            });
            navigate(`/meeting/${meeting.id}`);
        } catch (error: any) {
            toast({
                title: 'Processing Failed',
                description: error?.message || 'Failed to process uploaded audio.',
                variant: 'destructive'
            });
        } finally {
            setIsSaving(false);
        }
    };

    const handleTranscriptSubmit = async () => {
        if (!meetingTitle.trim() || pastedTranscript.trim().length < 15) {
            toast({
                title: 'Transcript too short',
                description: 'Please enter a title and at least 15 characters of transcript text.',
                variant: 'destructive'
            });
            return;
        }

        setIsSaving(true);
        try {
            const segments = parseTranscriptText(pastedTranscript);
            const wordCount = segments.reduce(
                (acc, s) => acc + s.text.split(/\s+/).filter(Boolean).length,
                0
            );

            const meeting = await createMeeting(meetingTitle.trim(), {
                visibility,
                organization_id: visibility === 'organization' ? currentOrganization?.id || null : null,
                status: 'processing',
                metadata: {
                    transcript: segments,
                    word_count: wordCount,
                    ...(calendarEventId ? { calendar_event_id: calendarEventId, calendar_meet_link: calendarMeetLink, calendar_synced: true } : {}),
                }
            });
            if (!meeting) throw new Error('Failed to create meeting');

            const plainText = segments.map(s => `${s.speaker}: ${s.text}`).join('\n');
            await analyzeMeeting(meeting.id, plainText);

            toast({
                title: 'Transcript Analyzed',
                description: 'Summary, action items, and insights are ready!'
            });
            navigate(`/meeting/${meeting.id}`);
        } catch (error: any) {
            toast({
                title: 'Analysis Failed',
                description: error?.message || 'Could not analyze transcript.',
                variant: 'destructive'
            });
        } finally {
            setIsSaving(false);
        }
    };

    const handleTranscriptFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        setPastedTranscript(text);
        if (!meetingTitle.trim()) {
            setMeetingTitle(file.name.replace(/\.[^/.]+$/, ''));
        }
    };

    return (
        <div className="container max-w-6xl mx-auto py-4">
            {/* Header */}
            <div className="flex items-center gap-4 mb-6">
                <Button variant="ghost" size="icon" onClick={handleCancel}>
                    <ArrowLeft className="h-5 w-5" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">New Meeting</h1>
                    <p className="text-muted-foreground">
                        {step === 'setup' && 'Record live audio, upload a recording, or import a transcript'}
                        {step === 'recording' && 'Recording & live transcription in progress'}
                        {step === 'save' && 'Review and save your meeting'}
                    </p>
                </div>
            </div>

            {step === 'setup' ? (
                <div className="max-w-3xl mx-auto space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Meeting Configuration</CardTitle>
                            <CardDescription>
                                Set the meeting title and visibility before capturing
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid gap-4 sm:grid-cols-3">
                                <div className="sm:col-span-2 space-y-2">
                                    <Label htmlFor="meeting-title">Meeting Title</Label>
                                    <Input
                                        id="meeting-title"
                                        placeholder="e.g., Q4 Roadmap Sync, Client Discovery Call"
                                        value={meetingTitle}
                                        onChange={(e) => setMeetingTitle(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Visibility</Label>
                                    <Select value={visibility} onValueChange={(v: MeetingVisibility) => setVisibility(v)}>
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="private">
                                                <span className="flex items-center gap-2"><Lock className="h-3.5 w-3.5" /> Private</span>
                                            </SelectItem>
                                            <SelectItem value="team">
                                                <span className="flex items-center gap-2"><Users className="h-3.5 w-3.5" /> Team</span>
                                            </SelectItem>
                                            <SelectItem value="organization">
                                                <span className="flex items-center gap-2"><Building2 className="h-3.5 w-3.5" /> Organization</span>
                                            </SelectItem>
                                            <SelectItem value="public">
                                                <span className="flex items-center gap-2"><Globe className="h-3.5 w-3.5" /> Public</span>
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {fromEvent && (
                                <Badge variant="secondary" className="gap-1.5">
                                    Linked to Calendar Event: {fromEvent.summary || fromEvent.title}
                                </Badge>
                            )}
                        </CardContent>
                    </Card>

                    <Tabs value={captureMode} onValueChange={(v: any) => setCaptureMode(v)}>
                        <TabsList className="grid w-full grid-cols-3">
                            <TabsTrigger value="record" className="gap-2">
                                <Mic className="h-4 w-4" />
                                Live Record
                            </TabsTrigger>
                            <TabsTrigger value="upload" className="gap-2">
                                <Upload className="h-4 w-4" />
                                Upload Audio
                            </TabsTrigger>
                            <TabsTrigger value="transcript" className="gap-2">
                                <FileText className="h-4 w-4" />
                                Paste Transcript
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="record">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Live Microphone Recording</CardTitle>
                                    <CardDescription>
                                        Captures audio and transcribes in real time, then generates AI summary, action items, and sentiment.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Button onClick={handleStartRecording} className="w-full" size="lg">
                                        <Mic className="mr-2 h-5 w-5" />
                                        Start Live Recording
                                    </Button>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="upload">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Upload Audio Recording</CardTitle>
                                    <CardDescription>
                                        Upload an existing recording (.mp3, .wav, .webm, .m4a, .ogg). Gemini AI will transcribe speakers and extract insights automatically.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <label className="flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-8 cursor-pointer hover:border-primary/60 hover:bg-muted/30 transition-colors">
                                        <Upload className="h-10 w-10 text-muted-foreground mb-3" />
                                        <span className="text-sm font-medium">
                                            {uploadedFile ? uploadedFile.name : 'Click to choose an audio file'}
                                        </span>
                                        <span className="text-xs text-muted-foreground mt-1">
                                            {uploadedFile
                                                ? `${(uploadedFile.size / (1024 * 1024)).toFixed(2)} MB`
                                                : 'Supports MP3, WAV, WEBM, M4A, OGG (up to 25 MB)'}
                                        </span>
                                        <input
                                            type="file"
                                            accept="audio/*,video/webm"
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                    setUploadedFile(file);
                                                    if (!meetingTitle.trim()) {
                                                        setMeetingTitle(file.name.replace(/\.[^/.]+$/, ''));
                                                    }
                                                }
                                            }}
                                        />
                                    </label>

                                    <Button
                                        onClick={handleUploadAudioSubmit}
                                        disabled={isSaving || !uploadedFile}
                                        className="w-full"
                                        size="lg"
                                    >
                                        {isSaving ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Transcribing & Analyzing with AI...
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles className="mr-2 h-4 w-4" />
                                                Upload & Analyze Meeting
                                            </>
                                        )}
                                    </Button>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="transcript">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Paste or Import Transcript</CardTitle>
                                    <CardDescription>
                                        Format lines as &quot;Speaker: text&quot; or paste plain meeting notes. You can also import a .txt or .vtt file.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="paste-transcript">Transcript Text</Label>
                                        <label className="text-xs text-primary hover:underline cursor-pointer">
                                            Import .txt / .vtt file
                                            <input
                                                type="file"
                                                accept=".txt,.vtt,.srt,.md"
                                                className="hidden"
                                                onChange={handleTranscriptFileUpload}
                                            />
                                        </label>
                                    </div>
                                    <Textarea
                                        id="paste-transcript"
                                        rows={8}
                                        placeholder="Sarah: Let's finalize the Q4 launch timeline by Friday.&#10;Alex: I will update the API docs and share them with QA tomorrow."
                                        value={pastedTranscript}
                                        onChange={(e) => setPastedTranscript(e.target.value)}
                                    />
                                    <Button
                                        onClick={handleTranscriptSubmit}
                                        disabled={isSaving || pastedTranscript.trim().length < 15}
                                        className="w-full"
                                        size="lg"
                                    >
                                        {isSaving ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Analyzing Transcript...
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles className="mr-2 h-4 w-4" />
                                                Save & Generate AI Insights
                                            </>
                                        )}
                                    </Button>
                                </CardContent>
                            </Card>
                        </TabsContent>
                    </Tabs>
                </div>
            ) : (
                <div className="grid gap-8 lg:grid-cols-2">
                    <div className="space-y-4">
                        {step === 'recording' && (
                            <RecordingInterface
                                onRecordingComplete={handleRecordingComplete}
                                onCancel={handleCancel}
                            />
                        )}

                        {step === 'save' && (
                            <Card>
                                <CardHeader>
                                    <CardTitle>Save Recording</CardTitle>
                                    <CardDescription>
                                        Review and save your meeting recording
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div>
                                        <label className="text-sm font-medium text-muted-foreground">Meeting Title</label>
                                        <p className="text-lg font-semibold">{meetingTitle}</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-sm font-medium text-muted-foreground">Duration</label>
                                            <p className="text-lg font-semibold">
                                                {Math.floor(recordingDuration / 60)}m {recordingDuration % 60}s
                                            </p>
                                        </div>
                                        <div>
                                            <label className="text-sm font-medium text-muted-foreground">Transcript</label>
                                            <p className="text-lg font-semibold">
                                                {transcriptSegments.length} segments
                                            </p>
                                        </div>
                                    </div>
                                    <Button
                                        onClick={handleSaveRecording}
                                        disabled={isSaving}
                                        className="w-full"
                                        size="lg"
                                    >
                                        {isSaving ? (
                                            <>
                                                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                                Saving & Queuing AI...
                                            </>
                                        ) : (
                                            <>
                                                <Save className="mr-2 h-5 w-5" />
                                                Save & Analyze Meeting
                                            </>
                                        )}
                                    </Button>
                                </CardContent>
                            </Card>
                        )}
                    </div>

                    <div>
                        <TranscriptDisplay
                            segments={transcriptSegments}
                            interimText={interimTranscript}
                            isRecording={step === 'recording'}
                        />
                    </div>
                </div>
            )}
        </div>
    );
};
