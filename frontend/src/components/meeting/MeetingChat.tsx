import React, { useState, useRef, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { ScrollArea } from '../ui/scroll-area';
import { Sparkles, Send, Loader2, Bot, User } from 'lucide-react';
import { useMeetingStore } from '../../stores/meetingStore';
import { useToast } from '../ui/use-toast';

interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
}

interface MeetingChatProps {
    meetingId: string;
    hasTranscript: boolean;
}

const SUGGESTED_PROMPTS = [
    'Draft a concise follow-up email to attendees',
    'What were the biggest risks or blockers raised?',
    'Summarize this meeting in 3 bullet points for Slack',
    'Who is responsible for each next step?'
];

export const MeetingChat: React.FC<MeetingChatProps> = ({ meetingId, hasTranscript }) => {
    const { sendAIChat } = useMeetingStore();
    const { toast } = useToast();
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isSending, setIsSending] = useState(false);
    const endRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isSending]);

    const handleSend = async (promptText?: string) => {
        const text = (promptText ?? input).trim();
        if (!text || isSending) return;

        const userMsg: ChatMessage = { role: 'user', content: text };
        const nextHistory = [...messages, userMsg];
        setMessages(nextHistory);
        if (!promptText) setInput('');
        setIsSending(true);

        try {
            const reply = await sendAIChat(meetingId, text, messages);
            setMessages([...nextHistory, { role: 'assistant', content: reply }]);
        } catch (error) {
            const msg = error instanceof Error ? error.message : 'Failed to get AI response';
            toast({
                title: 'AI Chat Error',
                description: msg,
                variant: 'destructive'
            });
        } finally {
            setIsSending(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-primary" />
                    Ask AI About This Meeting
                </CardTitle>
                <CardDescription>
                    Ask follow-up questions, draft emails, or clarify details grounded in the transcript
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {!hasTranscript && (
                    <div className="p-3 rounded-lg bg-muted/60 text-xs text-muted-foreground">
                        Note: This meeting has no transcript yet, so AI responses may be limited.
                    </div>
                )}

                {/* Quick prompts */}
                {messages.length === 0 && (
                    <div className="flex flex-wrap gap-2">
                        {SUGGESTED_PROMPTS.map((prompt) => (
                            <Button
                                key={prompt}
                                variant="outline"
                                size="sm"
                                className="text-xs h-auto py-1.5 px-3"
                                onClick={() => handleSend(prompt)}
                                disabled={isSending}
                            >
                                {prompt}
                            </Button>
                        ))}
                    </div>
                )}

                {/* Chat history */}
                <ScrollArea className="h-[340px] pr-3 border rounded-lg p-3 bg-muted/20">
                    {messages.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground py-12">
                            <Bot className="h-10 w-10 mb-2 opacity-40" />
                            <p className="text-sm font-medium">Ask anything about this meeting</p>
                            <p className="text-xs mt-1">Click a prompt above or type your own question below.</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {messages.map((msg, idx) => (
                                <div
                                    key={idx}
                                    className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                                >
                                    {msg.role === 'assistant' && (
                                        <div className="h-7 w-7 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                                            <Bot className="h-4 w-4" />
                                        </div>
                                    )}
                                    <div
                                        className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                                            msg.role === 'user'
                                                ? 'bg-primary text-primary-foreground'
                                                : 'bg-card border'
                                        }`}
                                    >
                                        {msg.content}
                                    </div>
                                    {msg.role === 'user' && (
                                        <div className="h-7 w-7 rounded-full bg-secondary text-secondary-foreground flex items-center justify-center shrink-0 mt-0.5">
                                            <User className="h-4 w-4" />
                                        </div>
                                    )}
                                </div>
                            ))}
                            {isSending && (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                    Thinking...
                                </div>
                            )}
                            <div ref={endRef} />
                        </div>
                    )}
                </ScrollArea>

                {/* Input bar */}
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        handleSend();
                    }}
                    className="flex gap-2"
                >
                    <Input
                        placeholder="Ask a question about decisions, tasks, or topics..."
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        disabled={isSending}
                    />
                    <Button type="submit" disabled={isSending || !input.trim()}>
                        {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
};
