import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarConnection } from '../components/calendar/CalendarConnection';
import { CalendarEvents } from '../components/calendar/CalendarEvents';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Badge } from '../components/ui/badge';
import { Checkbox } from '../components/ui/checkbox';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../components/ui/select';
import {
    User,
    Bell,
    Shield,
    Calendar,
    Users,
    UserPlus,
    Download,
    Trash2,
    Repeat,
    Plus,
    RefreshCw,
    Clock,
    Check
} from 'lucide-react';
import { MeetingTemplates } from '../components/calendar/MeetingTemplates';
import { MembersList } from '../components/teams/MembersList';
import { InviteMemberDialog } from '../components/teams/InviteMemberDialog';
import { OrganizationSwitcher } from '../components/teams/OrganizationSwitcher';
import { useOrganizationStore } from '../stores/organizationStore';
import { useAuthStore } from '../stores/authStore';
import { useTheme, type Theme } from '../components/ThemeProvider';
import { autoScheduler } from '../services/autoScheduler';
import { Button } from '../components/ui/button';
import { supabase } from '../lib/supabase';
import { useToast } from '../components/ui/use-toast';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '../components/ui/alert-dialog';

const VALID_TABS = ['profile', 'calendar', 'notifications', 'privacy', 'team', 'schedules'];

export const Settings: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialTab = searchParams.get('tab');
    const [activeTab, setActiveTab] = useState(
        initialTab && VALID_TABS.includes(initialTab) ? initialTab : 'calendar'
    );

    const { user, setUser } = useAuthStore();
    const { theme, setTheme } = useTheme();
    const { toast } = useToast();
    const { currentOrganization, teams, fetchTeams, createTeam } = useOrganizationStore();

    const [showInviteDialog, setShowInviteDialog] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const navigate = useNavigate();

    // Profile state
    const [fullName, setFullName] = useState(user?.user_metadata?.full_name || '');
    const [defaultLang, setDefaultLang] = useState(() => localStorage.getItem('sma-speech-lang') || 'en-US');
    const [savingProfile, setSavingProfile] = useState(false);

    // Notification preferences
    const [notifPrefs, setNotifPrefs] = useState(() => {
        const saved = localStorage.getItem('sma-notif-prefs');
        return saved ? JSON.parse(saved) : {
            aiAnalysis: true,
            calendarReminders: true,
            mentions: true,
            weeklyDigest: false,
        };
    });
    const [savingNotifs, setSavingNotifs] = useState(false);

    // Team & Invitations state
    const [newTeamName, setNewTeamName] = useState('');
    const [newTeamDesc, setNewTeamDesc] = useState('');
    const [pendingInvites, setPendingInvites] = useState<any[]>([]);
    const [loadingInvites, setLoadingInvites] = useState(false);

    // Recurring schedules state
    const [scheduleRules, setScheduleRules] = useState(() => autoScheduler.getRules());

    useEffect(() => {
        const tabParam = searchParams.get('tab');
        if (tabParam && VALID_TABS.includes(tabParam)) {
            setActiveTab(tabParam);
        }
    }, [searchParams]);

    // Load profile & notification preferences from Supabase profiles table
    useEffect(() => {
        const loadProfile = async () => {
            if (!user) return;
            const { data } = await supabase
                .from('profiles')
                .select('full_name, notification_preferences, preferences')
                .eq('id', user.id)
                .single();

            if (data) {
                if (data.full_name) setFullName(data.full_name);
                if (data.notification_preferences) setNotifPrefs(data.notification_preferences);
                if (data.preferences?.defaultLanguage) setDefaultLang(data.preferences.defaultLanguage);
            }
        };
        loadProfile();
    }, [user]);

    const fetchPendingInvitations = async () => {
        if (!currentOrganization) return;
        setLoadingInvites(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const res = await fetch(
                `${import.meta.env.VITE_API_URL}/api/organizations/${currentOrganization.id}/invitations`,
                { headers: { Authorization: `Bearer ${session?.access_token}` } }
            );
            if (res.ok) {
                const json = await res.json();
                setPendingInvites(json.invitations || []);
            }
        } catch {
            // Silently ignore if user isn't admin/owner
        } finally {
            setLoadingInvites(false);
        }
    };

    useEffect(() => {
        if (currentOrganization) {
            fetchTeams(currentOrganization.id);
            fetchPendingInvitations();
        }
    }, [currentOrganization?.id]);

    const handleTabChange = (val: string) => {
        setActiveTab(val);
        setSearchParams({ tab: val });
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setSavingProfile(true);
        try {
            localStorage.setItem('sma-speech-lang', defaultLang);

            const { data: authData, error: authError } = await supabase.auth.updateUser({
                data: { full_name: fullName.trim() }
            });
            if (authError) throw authError;
            if (authData.user) setUser(authData.user);

            await supabase
                .from('profiles')
                .update({
                    full_name: fullName.trim(),
                    preferences: { defaultLanguage: defaultLang, theme },
                    updated_at: new Date().toISOString()
                })
                .eq('id', user.id);

            toast({ title: 'Profile saved', description: 'Your account preferences have been updated.' });
        } catch (err: any) {
            toast({
                title: 'Update failed',
                description: err?.message || 'Could not update profile.',
                variant: 'destructive'
            });
        } finally {
            setSavingProfile(false);
        }
    };

    const handleSaveNotifications = async () => {
        setSavingNotifs(true);
        try {
            localStorage.setItem('sma-notif-prefs', JSON.stringify(notifPrefs));
            if (user) {
                await supabase
                    .from('profiles')
                    .update({ notification_preferences: notifPrefs })
                    .eq('id', user.id);
            }
            toast({ title: 'Notification preferences saved' });
        } catch {
            toast({ title: 'Error', description: 'Failed to save preferences', variant: 'destructive' });
        } finally {
            setSavingNotifs(false);
        }
    };

    const handleCreateTeam = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!currentOrganization || !newTeamName.trim()) return;
        const created = await createTeam(currentOrganization.id, newTeamName.trim(), newTeamDesc.trim() || undefined);
        if (created) {
            setNewTeamName('');
            setNewTeamDesc('');
            toast({ title: 'Team created', description: `"${created.name}" added to ${currentOrganization.name}` });
        }
    };

    const handleRevokeInvite = async (inviteId: string) => {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`${import.meta.env.VITE_API_URL}/api/invitations/${inviteId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${session?.access_token}` }
        });
        if (res.ok) {
            setPendingInvites(prev => prev.filter(i => i.id !== inviteId));
            toast({ title: 'Invitation revoked' });
        }
    };

    return (
        <div className="container max-w-4xl mx-auto py-4">
            <h1 className="text-3xl font-bold tracking-tight mb-6">Settings</h1>

            <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
                <TabsList className="flex flex-wrap h-auto gap-1">
                    <TabsTrigger value="profile" className="flex items-center gap-2">
                        <User className="h-4 w-4" />
                        Profile
                    </TabsTrigger>
                    <TabsTrigger value="calendar" className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        Calendar
                    </TabsTrigger>
                    <TabsTrigger value="notifications" className="flex items-center gap-2">
                        <Bell className="h-4 w-4" />
                        Notifications
                    </TabsTrigger>
                    <TabsTrigger value="schedules" className="flex items-center gap-2">
                        <Repeat className="h-4 w-4" />
                        Schedules
                    </TabsTrigger>
                    <TabsTrigger value="team" className="flex items-center gap-2">
                        <Users className="h-4 w-4" />
                        Team
                    </TabsTrigger>
                    <TabsTrigger value="privacy" className="flex items-center gap-2">
                        <Shield className="h-4 w-4" />
                        Privacy
                    </TabsTrigger>
                </TabsList>

                {/* Profile Tab */}
                <TabsContent value="profile">
                    <Card>
                        <CardHeader>
                            <CardTitle>Profile & Workspace Preferences</CardTitle>
                            <CardDescription>
                                Manage your display name, theme appearance, and default transcription settings
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSaveProfile} className="space-y-5 max-w-lg">
                                <div className="space-y-2">
                                    <Label htmlFor="profile-email">Email Address</Label>
                                    <Input id="profile-email" value={user?.email || ''} disabled />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="profile-name">Full Name</Label>
                                    <Input
                                        id="profile-name"
                                        placeholder="Your full name"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label>Theme Appearance</Label>
                                        <Select value={theme} onValueChange={(v: Theme) => setTheme(v)}>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="system">System Default</SelectItem>
                                                <SelectItem value="light">Light Mode</SelectItem>
                                                <SelectItem value="dark">Dark Mode</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2">
                                        <Label>Default Speech Language</Label>
                                        <Select value={defaultLang} onValueChange={setDefaultLang}>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="en-US">English (US)</SelectItem>
                                                <SelectItem value="en-GB">English (UK)</SelectItem>
                                                <SelectItem value="en-IN">English (India)</SelectItem>
                                                <SelectItem value="es-ES">Spanish</SelectItem>
                                                <SelectItem value="fr-FR">French</SelectItem>
                                                <SelectItem value="de-DE">German</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <Button type="submit" disabled={savingProfile}>
                                    <Check className="h-4 w-4 mr-2" />
                                    {savingProfile ? 'Saving...' : 'Save Preferences'}
                                </Button>
                            </form>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Notifications Tab */}
                <TabsContent value="notifications">
                    <Card>
                        <CardHeader>
                            <CardTitle>Notification Preferences</CardTitle>
                            <CardDescription>
                                Choose which events trigger email and in-app notifications
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {[
                                {
                                    key: 'aiAnalysis',
                                    title: 'AI Analysis Complete',
                                    desc: 'Notify when summary, action items, and insights finish processing'
                                },
                                {
                                    key: 'mentions',
                                    title: 'Comment @Mentions',
                                    desc: 'Notify when a teammate mentions you in a meeting discussion'
                                },
                                {
                                    key: 'calendarReminders',
                                    title: 'Upcoming Meeting Reminders',
                                    desc: 'Remind before scheduled Google Calendar meetings start'
                                },
                                {
                                    key: 'weeklyDigest',
                                    title: 'Weekly Summary Digest',
                                    desc: 'Receive a weekly recap of action items and meeting sentiment'
                                }
                            ].map((item) => (
                                <label
                                    key={item.key}
                                    className="flex items-start justify-between gap-4 p-4 rounded-lg border cursor-pointer hover:bg-muted/40 transition-colors"
                                >
                                    <div>
                                        <p className="font-medium text-sm">{item.title}</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                                    </div>
                                    <Checkbox
                                        checked={!!notifPrefs[item.key]}
                                        onCheckedChange={(checked) =>
                                            setNotifPrefs((prev: any) => ({ ...prev, [item.key]: !!checked }))
                                        }
                                    />
                                </label>
                            ))}

                            <Button onClick={handleSaveNotifications} disabled={savingNotifs}>
                                {savingNotifs ? 'Saving...' : 'Save Notification Settings'}
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Calendar Tab */}
                <TabsContent value="calendar" className="space-y-6">
                    <CalendarConnection />
                    <MeetingTemplates />
                    <CalendarEvents />
                </TabsContent>

                {/* Recurring Schedules Tab */}
                <TabsContent value="schedules">
                    <Card>
                        <CardHeader>
                            <CardTitle>Recurring Meeting Schedules</CardTitle>
                            <CardDescription>
                                Manage automated recurring calendar rules created from meetings
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {scheduleRules.length === 0 ? (
                                <div className="text-center py-10 text-muted-foreground">
                                    <Repeat className="h-10 w-10 mx-auto mb-3 opacity-40" />
                                    <p className="text-sm">No recurring schedules configured yet.</p>
                                    <p className="text-xs mt-1">Open any meeting and click &quot;Recurring&quot; to add one.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {scheduleRules.map((rule) => (
                                        <div key={rule.id} className="flex items-center justify-between p-4 rounded-lg border">
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant={rule.enabled ? 'default' : 'secondary'} className="capitalize">
                                                        {rule.frequency}
                                                    </Badge>
                                                    <span className="text-sm font-medium flex items-center gap-1">
                                                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                                        {rule.time} ({rule.duration} min)
                                                    </span>
                                                </div>
                                                <p className="text-xs text-muted-foreground">
                                                    Next run: {new Date(rule.nextRun).toLocaleString()}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        autoScheduler.toggleRule(rule.id);
                                                        setScheduleRules([...autoScheduler.getRules()]);
                                                    }}
                                                >
                                                    {rule.enabled ? 'Pause' : 'Resume'}
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="text-destructive"
                                                    onClick={() => {
                                                        autoScheduler.removeRule(rule.id);
                                                        setScheduleRules([...autoScheduler.getRules()]);
                                                    }}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Team Tab */}
                <TabsContent value="team" className="space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <h2 className="text-xl font-bold">Workspace & Team</h2>
                            <p className="text-sm text-muted-foreground">
                                Switch workspaces, organize teams, and invite collaborators
                            </p>
                        </div>
                        <OrganizationSwitcher />
                    </div>

                    {currentOrganization ? (
                        <>
                            {/* Members */}
                            <Card>
                                <CardHeader className="flex flex-row items-center justify-between">
                                    <div>
                                        <CardTitle>Members of {currentOrganization.name}</CardTitle>
                                        <CardDescription>Manage roles and workspace access</CardDescription>
                                    </div>
                                    <Button onClick={() => setShowInviteDialog(true)}>
                                        <UserPlus className="h-4 w-4 mr-2" />
                                        Invite Member
                                    </Button>
                                </CardHeader>
                                <CardContent>
                                    <MembersList organizationId={currentOrganization.id} />
                                </CardContent>
                            </Card>

                            {/* Pending Invitations */}
                            <Card>
                                <CardHeader className="flex flex-row items-center justify-between">
                                    <div>
                                        <CardTitle className="text-lg">Pending Invitations</CardTitle>
                                        <CardDescription>Invites awaiting acceptance</CardDescription>
                                    </div>
                                    <Button variant="ghost" size="icon" onClick={fetchPendingInvitations} disabled={loadingInvites}>
                                        <RefreshCw className={`h-4 w-4 ${loadingInvites ? 'animate-spin' : ''}`} />
                                    </Button>
                                </CardHeader>
                                <CardContent>
                                    {pendingInvites.length === 0 ? (
                                        <p className="text-sm text-muted-foreground">No pending invitations.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {pendingInvites.map((inv) => (
                                                <div key={inv.id} className="flex items-center justify-between p-3 rounded-lg border text-sm">
                                                    <div>
                                                        <p className="font-medium">{inv.email}</p>
                                                        <p className="text-xs text-muted-foreground capitalize">
                                                            Role: {inv.role} · Expires {new Date(inv.expires_at).toLocaleDateString()}
                                                        </p>
                                                    </div>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="text-destructive"
                                                        onClick={() => handleRevokeInvite(inv.id)}
                                                    >
                                                        Revoke
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            {/* Teams inside Organization */}
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-lg">Teams</CardTitle>
                                    <CardDescription>Group members into teams for focused meeting sharing</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <form onSubmit={handleCreateTeam} className="flex flex-col sm:flex-row gap-2">
                                        <Input
                                            placeholder="Team name (e.g., Engineering)"
                                            value={newTeamName}
                                            onChange={(e) => setNewTeamName(e.target.value)}
                                        />
                                        <Input
                                            placeholder="Description (optional)"
                                            value={newTeamDesc}
                                            onChange={(e) => setNewTeamDesc(e.target.value)}
                                        />
                                        <Button type="submit" disabled={!newTeamName.trim()} className="shrink-0">
                                            <Plus className="h-4 w-4 mr-1" />
                                            Create Team
                                        </Button>
                                    </form>

                                    {teams.length > 0 && (
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            {teams.map((t) => (
                                                <div key={t.id} className="p-3 rounded-lg border">
                                                    <p className="font-medium text-sm">{t.name}</p>
                                                    {t.description && (
                                                        <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            <InviteMemberDialog
                                open={showInviteDialog}
                                onOpenChange={(open) => {
                                    setShowInviteDialog(open);
                                    if (!open) fetchPendingInvitations();
                                }}
                                organizationId={currentOrganization.id}
                            />
                        </>
                    ) : (
                        <Card>
                            <CardContent className="text-center py-12">
                                <Users className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
                                <h3 className="text-lg font-medium mb-2">No Workspace Selected</h3>
                                <p className="text-muted-foreground mb-4">
                                    Use the workspace selector above to create or select a workspace.
                                </p>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>

                {/* Privacy Tab */}
                <TabsContent value="privacy">
                    <Card>
                        <CardHeader>
                            <CardTitle>Privacy & Data</CardTitle>
                            <CardDescription>
                                Manage your data and privacy settings
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div>
                                <h3 className="text-lg font-medium mb-2">Export Your Data</h3>
                                <p className="text-sm text-muted-foreground mb-4">
                                    Download a copy of all your data in JSON format
                                </p>
                                <Button
                                    variant="outline"
                                    onClick={async () => {
                                        const { data: { session } } = await supabase.auth.getSession();
                                        const response = await fetch(
                                            `${import.meta.env.VITE_API_URL}/api/export/user/export`,
                                            {
                                                headers: { 'Authorization': `Bearer ${session?.access_token}` }
                                            }
                                        );
                                        if (response.ok) {
                                            const blob = await response.blob();
                                            const url = window.URL.createObjectURL(blob);
                                            const a = document.createElement('a');
                                            a.href = url;
                                            a.download = 'user-data.json';
                                            a.click();
                                            window.URL.revokeObjectURL(url);
                                        }
                                    }}
                                >
                                    <Download className="h-4 w-4 mr-2" />
                                    Export All Data
                                </Button>
                            </div>

                            <div className="pt-4 border-t">
                                <h3 className="text-lg font-medium mb-2 text-red-600">Delete Account</h3>
                                <p className="text-sm text-muted-foreground mb-4">
                                    Permanently delete your account and all associated data. This action cannot be undone.
                                </p>
                                <Button variant="destructive" onClick={() => setShowDeleteConfirm(true)}>
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete Account
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    This will permanently delete your account and all your data,
                                    including meetings, comments, and calendar connections.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                    onClick={async () => {
                                        const { data: { session } } = await supabase.auth.getSession();
                                        const response = await fetch(
                                            `${import.meta.env.VITE_API_URL}/api/export/user/account`,
                                            {
                                                method: 'DELETE',
                                                headers: { 'Authorization': `Bearer ${session?.access_token}` }
                                            }
                                        );
                                        if (response.ok) {
                                            await supabase.auth.signOut();
                                            navigate('/login');
                                        }
                                    }}
                                    className="bg-red-600"
                                >
                                    Delete Account
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </TabsContent>
            </Tabs>
        </div>
    );
};
