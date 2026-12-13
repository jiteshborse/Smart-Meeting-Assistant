import React from 'react';
import { Badge } from '../ui/badge';
import { Loader2, CheckCircle2, XCircle, Clock, Mic, Calendar } from 'lucide-react';

interface AIStatusBadgeProps {
    status: 'processing' | 'completed' | 'failed' | 'pending' | 'scheduled' | 'recording';
}

export const AIStatusBadge: React.FC<AIStatusBadgeProps> = ({ status }) => {
    const config: Record<string, { icon: any; text: string; className: string }> = {
        processing: {
            icon: Loader2,
            text: 'AI Processing',
            className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 animate-pulse'
        },
        completed: {
            icon: CheckCircle2,
            text: 'AI Ready',
            className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
        },
        failed: {
            icon: XCircle,
            text: 'AI Failed',
            className: 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-300'
        },
        recording: {
            icon: Mic,
            text: 'Recording',
            className: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300'
        },
        scheduled: {
            icon: Calendar,
            text: 'Scheduled',
            className: 'bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-300'
        },
        pending: {
            icon: Clock,
            text: 'Pending',
            className: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300'
        }
    };

    const { icon: Icon, text, className } = config[status] || config.pending;

    return (
        <Badge variant="secondary" className={`flex items-center gap-1 font-medium ${className}`}>
            <Icon className={`h-3 w-3 ${status === 'processing' ? 'animate-spin' : ''}`} />
            {text}
        </Badge>
    );
};
