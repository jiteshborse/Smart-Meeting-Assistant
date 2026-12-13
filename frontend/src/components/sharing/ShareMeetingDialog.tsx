import React, { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../ui/select';
import { Badge } from '../ui/badge';
import { useToast } from '../ui/use-toast';
import { supabase } from '../../lib/supabase';
import { Copy, Globe, Lock, Users, Building2, X, UserPlus } from 'lucide-react';

interface ShareMeetingDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    meetingId: string;
    currentVisibility: string;
    currentSharedWith: string[];
    onUpdate: () => void;
}

export const ShareMeetingDialog: React.FC<ShareMeetingDialogProps> = ({
    open,
    onOpenChange,
    meetingId,
    currentVisibility,
    currentSharedWith,
    onUpdate
}) => {
    const [visibility, setVisibility] = useState(currentVisibility || 'private');
    const [sharedWith, setSharedWith] = useState<string[]>(currentSharedWith || []);
    const [profileLabels, setProfileLabels] = useState<Record<string, string>>({});
    const [emailInput, setEmailInput] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [copied, setCopied] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (open) {
            setVisibility(currentVisibility || 'private');
            setSharedWith(currentSharedWith || []);
        }
    }, [open, currentVisibility, currentSharedWith]);

    useEffect(() => {
        const loadLabels = async () => {
            if (sharedWith.length === 0) return;
            const { data } = await supabase
                .from('profiles')
                .select('id, email, full_name')
                .in('id', sharedWith);
            if (data) {
                const map: Record<string, string> = {};
                data.forEach(p => {
                    map[p.id] = p.full_name || p.email || p.id.substring(0, 8);
                });
                setProfileLabels(prev => ({ ...prev, ...map }));
            }
        };
        loadLabels();
    }, [sharedWith]);

    const handleAddUser = async () => {
        if (!emailInput.trim()) return;

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(emailInput.trim())) {
            toast({
                title: 'Error',
                description: 'Please enter a valid email address',
                variant: 'destructive'
            });
            return;
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('id, email, full_name')
            .eq('email', emailInput.trim())
            .single();

        if (!profile) {
            toast({
                title: 'User not found',
                description: 'No user found with that email address',
                variant: 'destructive'
            });
            return;
        }

        if (sharedWith.includes(profile.id)) {
            toast({
                title: 'Already shared',
                description: 'This meeting is already shared with that user',
                variant: 'destructive'
            });
            return;
        }

        setProfileLabels(prev => ({
            ...prev,
            [profile.id]: profile.full_name || profile.email || emailInput.trim()
        }));
        setSharedWith([...sharedWith, profile.id]);
        setEmailInput('');
    };

    const handleRemoveUser = (userId: string) => {
        setSharedWith(sharedWith.filter(id => id !== userId));
    };

    const handleSave = async () => {
        setIsSubmitting(true);
        try {
            const { error } = await supabase
                .from('meetings')
                .update({
                    visibility,
                    shared_with: sharedWith
                })
                .eq('id', meetingId);

            if (error) throw error;

            toast({
                title: 'Sharing updated',
                description: 'Meeting sharing settings have been saved'
            });
            onUpdate();
            onOpenChange(false);
        } catch {
            toast({
                title: 'Error',
                description: 'Failed to update sharing settings',
                variant: 'destructive'
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    const shareUrl = `${window.location.origin}/meeting/${meetingId}`;

    const handleCopyLink = () => {
        navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        toast({
            title: 'Link copied',
            description: 'Meeting link copied to clipboard'
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Share Meeting</DialogTitle>
                    <DialogDescription>
                        Control who can view this meeting
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-4">
                    <div className="space-y-2">
                        <Label>Visibility</Label>
                        <Select value={visibility} onValueChange={setVisibility}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="private">
                                    <div className="flex items-center gap-2">
                                        <Lock className="h-4 w-4" />
                                        Private — Only you
                                    </div>
                                </SelectItem>
                                <SelectItem value="team">
                                    <div className="flex items-center gap-2">
                                        <Users className="h-4 w-4" />
                                        Team — Shared users only
                                    </div>
                                </SelectItem>
                                <SelectItem value="organization">
                                    <div className="flex items-center gap-2">
                                        <Building2 className="h-4 w-4" />
                                        Organization — All workspace members
                                    </div>
                                </SelectItem>
                                <SelectItem value="public">
                                    <div className="flex items-center gap-2">
                                        <Globe className="h-4 w-4" />
                                        Public — Anyone with link
                                    </div>
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {(visibility === 'team' || visibility === 'private') && (
                        <div className="space-y-2">
                            <Label>Share with users</Label>
                            <div className="flex gap-2">
                                <Input
                                    placeholder="Enter email address"
                                    value={emailInput}
                                    onChange={(e) => setEmailInput(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddUser())}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    onClick={handleAddUser}
                                >
                                    <UserPlus className="h-4 w-4" />
                                </Button>
                            </div>

                            {sharedWith.length > 0 && (
                                <div className="flex flex-wrap gap-2 mt-2">
                                    {sharedWith.map((userId) => (
                                        <Badge key={userId} variant="secondary" className="flex items-center gap-1.5">
                                            <span>{profileLabels[userId] || `${userId.substring(0, 8)}...`}</span>
                                            <button type="button" onClick={() => handleRemoveUser(userId)}>
                                                <X className="h-3 w-3" />
                                            </button>
                                        </Badge>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label>Meeting Link</Label>
                        <div className="flex gap-2">
                            <Input
                                readOnly
                                value={shareUrl}
                                className="text-sm"
                            />
                            <Button variant="outline" size="icon" onClick={handleCopyLink}>
                                <Copy className="h-4 w-4" />
                            </Button>
                        </div>
                        {copied && <p className="text-xs text-green-600">Copied!</p>}
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                        Cancel
                    </Button>
                    <Button onClick={handleSave} disabled={isSubmitting}>
                        {isSubmitting ? 'Saving...' : 'Save'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
