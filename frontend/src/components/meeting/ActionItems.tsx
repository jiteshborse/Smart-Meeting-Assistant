import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '../ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../ui/select';
import {
    Calendar,
    CalendarPlus,
    User,
    AlertCircle,
    CheckCircle2,
    Clock,
    Plus,
    Trash2
} from 'lucide-react';
import type { ActionItem } from '../../types/database';
import { format } from 'date-fns';
import { ScheduleFollowUp } from '../calendar/ScheduleFollowUp';

interface ActionItemsProps {
    items: ActionItem[];
    onStatusChange: (id: string, status: string) => void;
    onAdd?: (item: Omit<ActionItem, 'id'>) => void;
    onDelete?: (id: string) => void;
}

const priorityColors = {
    high: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
    medium: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/50 dark:text-yellow-300',
    low: 'bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300'
};

const statusIcons = {
    pending: Clock,
    'in-progress': AlertCircle,
    completed: CheckCircle2
};

export const ActionItems: React.FC<ActionItemsProps> = ({
    items,
    onStatusChange,
    onAdd,
    onDelete
}) => {
    const [filter, setFilter] = useState<string>('all');
    const [schedulingItem, setSchedulingItem] = useState<ActionItem | null>(null);
    const [showAddDialog, setShowAddDialog] = useState(false);
    const [newItem, setNewItem] = useState({
        description: '',
        assignee: '',
        due_date: '',
        priority: 'medium' as 'high' | 'medium' | 'low',
    });

    const filteredItems = items.filter(item => {
        if (filter === 'all') return true;
        return item.status === filter;
    });

    const groupedByPriority = {
        high: filteredItems.filter(i => i.priority === 'high'),
        medium: filteredItems.filter(i => i.priority === 'medium'),
        low: filteredItems.filter(i => i.priority === 'low')
    };

    const handleCreate = () => {
        if (!newItem.description.trim() || !onAdd) return;
        onAdd({
            description: newItem.description.trim(),
            assignee: newItem.assignee.trim() || null,
            due_date: newItem.due_date || null,
            priority: newItem.priority,
            status: 'pending',
        });
        setNewItem({ description: '', assignee: '', due_date: '', priority: 'medium' });
        setShowAddDialog(false);
    };

    return (
        <>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                    <CardTitle className="text-lg">
                        Action Items ({items.filter(i => i.status === 'completed').length}/{items.length})
                    </CardTitle>
                    <div className="flex gap-2">
                        <select
                            className="text-sm border rounded-md px-2 py-1 bg-background"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                        >
                            <option value="all">All</option>
                            <option value="pending">Pending</option>
                            <option value="in-progress">In Progress</option>
                            <option value="completed">Completed</option>
                        </select>
                        {onAdd && (
                            <Button size="sm" onClick={() => setShowAddDialog(true)}>
                                <Plus className="h-4 w-4 mr-1" />
                                Add
                            </Button>
                        )}
                    </div>
                </CardHeader>
                <CardContent>
                    {items.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                            <CheckCircle2 className="h-12 w-12 mx-auto mb-4 opacity-50" />
                            <p>No action items yet</p>
                            <p className="text-sm">Run AI analysis or add an action item manually</p>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {(['high', 'medium', 'low'] as const).map(priority => (
                                groupedByPriority[priority].length > 0 && (
                                    <div key={priority}>
                                        <h4 className="text-sm font-medium mb-3 capitalize flex items-center gap-2">
                                            <span className={`w-2 h-2 rounded-full ${priority === 'high' ? 'bg-red-500' :
                                                priority === 'medium' ? 'bg-yellow-500' : 'bg-green-500'
                                                }`} />
                                            {priority} Priority ({groupedByPriority[priority].length})
                                        </h4>
                                        <div className="space-y-3">
                                            {groupedByPriority[priority].map((item) => {
                                                const StatusIcon = statusIcons[item.status] || Clock;

                                                return (
                                                    <div
                                                        key={item.id}
                                                        className="flex items-start gap-3 p-3 rounded-lg border hover:bg-muted/50 transition-colors"
                                                    >
                                                        <Checkbox
                                                            checked={item.status === 'completed'}
                                                            onCheckedChange={(checked) => {
                                                                onStatusChange(
                                                                    item.id,
                                                                    checked ? 'completed' : 'pending'
                                                                );
                                                            }}
                                                            className="mt-1"
                                                        />

                                                        <div className="flex-1 min-w-0">
                                                            <p className={`text-sm ${item.status === 'completed'
                                                                ? 'line-through text-muted-foreground'
                                                                : ''
                                                                }`}>
                                                                {item.description}
                                                            </p>

                                                            <div className="flex flex-wrap items-center gap-2 mt-2">
                                                                {item.assignee && (
                                                                    <div className="flex items-center text-xs text-muted-foreground">
                                                                        <User className="h-3 w-3 mr-1" />
                                                                        {item.assignee}
                                                                    </div>
                                                                )}

                                                                {item.due_date && (
                                                                    <div className="flex items-center text-xs text-muted-foreground">
                                                                        <Calendar className="h-3 w-3 mr-1" />
                                                                        Due {format(new Date(item.due_date), 'MMM d, yyyy')}
                                                                    </div>
                                                                )}

                                                                <Badge
                                                                    variant="secondary"
                                                                    className={`text-xs ${priorityColors[item.priority]}`}
                                                                >
                                                                    {item.priority}
                                                                </Badge>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const nextStatus =
                                                                            item.status === 'pending'
                                                                                ? 'in-progress'
                                                                                : item.status === 'in-progress'
                                                                                    ? 'completed'
                                                                                    : 'pending';
                                                                        onStatusChange(item.id, nextStatus);
                                                                    }}
                                                                    title="Click to cycle status"
                                                                >
                                                                    <Badge variant="outline" className="text-xs cursor-pointer hover:bg-muted">
                                                                        <StatusIcon className="h-3 w-3 mr-1" />
                                                                        {item.status}
                                                                    </Badge>
                                                                </button>

                                                                <div className="ml-auto flex items-center gap-1">
                                                                    <Button
                                                                        size="sm"
                                                                        variant="ghost"
                                                                        onClick={() => setSchedulingItem(item)}
                                                                        title="Schedule follow-up"
                                                                    >
                                                                        <CalendarPlus className="h-4 w-4" />
                                                                    </Button>
                                                                    {onDelete && (
                                                                        <Button
                                                                            size="sm"
                                                                            variant="ghost"
                                                                            className="text-muted-foreground hover:text-destructive"
                                                                            onClick={() => onDelete(item.id)}
                                                                            title="Delete action item"
                                                                        >
                                                                            <Trash2 className="h-4 w-4" />
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Add Action Item Dialog */}
            <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
                <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle>Add Action Item</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label>Task Description</Label>
                            <Input
                                placeholder="e.g., Send updated design specs to QA"
                                value={newItem.description}
                                onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                                <Label>Assignee</Label>
                                <Input
                                    placeholder="Name or email"
                                    value={newItem.assignee}
                                    onChange={(e) => setNewItem({ ...newItem, assignee: e.target.value })}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Priority</Label>
                                <Select
                                    value={newItem.priority}
                                    onValueChange={(v: 'high' | 'medium' | 'low') => setNewItem({ ...newItem, priority: v })}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="high">High</SelectItem>
                                        <SelectItem value="medium">Medium</SelectItem>
                                        <SelectItem value="low">Low</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Due Date (optional)</Label>
                            <Input
                                type="date"
                                value={newItem.due_date}
                                onChange={(e) => setNewItem({ ...newItem, due_date: e.target.value })}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setShowAddDialog(false)}>Cancel</Button>
                        <Button onClick={handleCreate} disabled={!newItem.description.trim()}>Add Item</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ScheduleFollowUp
                open={!!schedulingItem}
                onOpenChange={(open) => !open && setSchedulingItem(null)}
                meetingTitle={schedulingItem?.description}
                actionItem={schedulingItem ? {
                    description: schedulingItem.description,
                    assignee: schedulingItem.assignee || undefined
                } : undefined}
            />
        </>
    );
};
