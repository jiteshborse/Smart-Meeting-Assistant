import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Calendar } from '../components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
import { ScheduleFollowUp } from '../components/calendar/ScheduleFollowUp';
import { useCalendarStore } from '../stores/calendarStore';
import { useMeetingStore } from '../stores/meetingStore';
import { format } from 'date-fns';
import {
    Calendar as CalendarIcon,
    CheckCircle2,
    Clock,
    Users,
    Video,
    Plus,
    RefreshCw,
    ExternalLink
} from 'lucide-react';

export const CalendarPage: React.FC = () => {
    const navigate = useNavigate();
    const { events, isConnected, isLoading, checkConnection, fetchEvents } = useCalendarStore();
    const { meetings, fetchMeetings } = useMeetingStore();
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const [showScheduleModal, setShowScheduleModal] = useState(false);

    useEffect(() => {
        checkConnection();
        if (meetings.length === 0) {
            fetchMeetings();
        }
    }, [checkConnection, fetchMeetings, meetings.length]);

    useEffect(() => {
        if (isConnected) {
            fetchEvents();
        }
    }, [isConnected, fetchEvents]);

    const eventsByDate = useMemo(() => {
        return events.reduce((acc, event) => {
            const dateKey = format(new Date(event.start), 'yyyy-MM-dd');
            if (!acc[dateKey]) acc[dateKey] = [];
            acc[dateKey].push(event);
            return acc;
        }, {} as Record<string, typeof events>);
    }, [events]);

    const eventDates = useMemo(
        () => Object.keys(eventsByDate).map((d) => new Date(`${d}T00:00:00`)),
        [eventsByDate]
    );

    const getLinkedMeeting = (eventId: string) => {
        return meetings.find(m => m.metadata?.calendar_event_id === eventId);
    };

    const selectedKey = format(selectedDate, 'yyyy-MM-dd');
    const dayEvents = eventsByDate[selectedKey] || [];

    return (
        <div className="container max-w-6xl mx-auto py-4 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Calendar</h1>
                    <p className="text-muted-foreground">
                        View upcoming Google Calendar events and launch meeting recordings directly
                    </p>
                </div>
                <div className="flex gap-2">
                    {isConnected ? (
                        <>
                            <Button variant="outline" onClick={() => fetchEvents()} disabled={isLoading}>
                                <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
                                Sync
                            </Button>
                            <Button onClick={() => setShowScheduleModal(true)}>
                                <Plus className="h-4 w-4 mr-2" />
                                Schedule Event
                            </Button>
                        </>
                    ) : (
                        <Button onClick={() => navigate('/settings?tab=calendar')}>
                            Connect Google Calendar
                        </Button>
                    )}
                </div>
            </div>

            {!isConnected ? (
                <Card>
                    <CardContent className="text-center py-16">
                        <CalendarIcon className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
                        <h2 className="text-xl font-semibold mb-2">No Calendar Connected</h2>
                        <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                            Connect your Google Calendar in Settings to sync upcoming events, join Google Meet links, and record meetings with pre-filled details.
                        </p>
                        <Button onClick={() => navigate('/settings?tab=calendar')}>
                            Connect Calendar in Settings
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-6 lg:grid-cols-3">
                    {/* Calendar Picker */}
                    <Card className="lg:col-span-1 h-fit">
                        <CardHeader>
                            <CardTitle className="text-lg">Select Date</CardTitle>
                            <CardDescription>Dates with events are highlighted</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col items-center">
                            <Calendar
                                mode="single"
                                selected={selectedDate}
                                onSelect={(d) => d && setSelectedDate(d)}
                                modifiers={{ hasEvents: eventDates }}
                                modifiersClassNames={{
                                    hasEvents: 'bg-primary/15 text-primary font-semibold rounded-md'
                                }}
                                className="rounded-md border"
                            />
                        </CardContent>
                    </Card>

                    {/* Events list */}
                    <div className="lg:col-span-2">
                        <Card>
                            <CardHeader>
                                <CardTitle>
                                    Events for {format(selectedDate, 'EEEE, MMMM d, yyyy')}
                                </CardTitle>
                                <CardDescription>
                                    {dayEvents.length} {dayEvents.length === 1 ? 'event' : 'events'} scheduled
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-4">
                                    {dayEvents.length > 0 ? (
                                        dayEvents.map(event => {
                                            const linkedMeeting = getLinkedMeeting(event.id);

                                            return (
                                                <div
                                                    key={event.id}
                                                    className="p-4 rounded-lg border hover:bg-muted/40 transition-colors"
                                                >
                                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                                        <div>
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <h3 className="font-semibold">{event.summary}</h3>
                                                                {event.hangoutLink && (
                                                                    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                                                        <Video className="h-3 w-3 mr-1" />
                                                                        Google Meet
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-4 mt-1.5 text-sm text-muted-foreground">
                                                                <div className="flex items-center">
                                                                    <Clock className="h-3.5 w-3.5 mr-1" />
                                                                    {format(new Date(event.start), 'h:mm a')} - {format(new Date(event.end), 'h:mm a')}
                                                                </div>
                                                                {event.attendees && event.attendees.length > 0 && (
                                                                    <div className="flex items-center">
                                                                        <Users className="h-3.5 w-3.5 mr-1" />
                                                                        {event.attendees.length} attendees
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-2 shrink-0">
                                                            {event.hangoutLink && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() => window.open(event.hangoutLink, '_blank')}
                                                                >
                                                                    <ExternalLink className="h-3.5 w-3.5 mr-1" />
                                                                    Join
                                                                </Button>
                                                            )}
                                                            {linkedMeeting ? (
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                                                    onClick={() => navigate(`/meeting/${linkedMeeting.id}`)}
                                                                >
                                                                    <CheckCircle2 className="h-4 w-4 mr-1" />
                                                                    View Meeting
                                                                </Button>
                                                            ) : (
                                                                <Button
                                                                    size="sm"
                                                                    onClick={() => navigate('/meetings/new', {
                                                                        state: { fromEvent: event }
                                                                    })}
                                                                >
                                                                    Record Meeting
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {event.description && (
                                                        <p className="text-sm text-muted-foreground mt-2 line-clamp-2">
                                                            {event.description}
                                                        </p>
                                                    )}
                                                </div>
                                            );
                                        })
                                    ) : (
                                        <div className="text-center py-12 text-muted-foreground">
                                            <CalendarIcon className="h-12 w-12 mx-auto mb-4 opacity-40" />
                                            <p>No events scheduled for this day</p>
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="mt-4"
                                                onClick={() => setShowScheduleModal(true)}
                                            >
                                                <Plus className="h-4 w-4 mr-1" />
                                                Schedule Event
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            )}

            <ScheduleFollowUp
                open={showScheduleModal}
                onOpenChange={setShowScheduleModal}
            />
        </div>
    );
};
