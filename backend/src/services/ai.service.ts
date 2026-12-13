import { GoogleGenerativeAI, GenerativeModel } from '@google/generative-ai';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
const MODEL_NAME = process.env.GEMINI_MODEL || 'gemini-2.0-flash';

const jsonModel = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
    }
});

const textModel = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: {
        temperature: 0.4,
    }
});

export interface SummaryResponse {
    executive: string;
    detailed: string;
    bulletPoints: string[];
}

export interface ActionItem {
    description: string;
    assignee: string | null;
    dueDate: string | null;
    priority: 'high' | 'medium' | 'low';
}

export interface Decision {
    description: string;
    consensus: 'unanimous' | 'majority' | 'contested';
}

export interface Topic {
    name: string;
    relevance: number;
}

export interface SentimentAnalysis {
    score: number;
    magnitude: number;
    primaryEmotion: 'positive' | 'negative' | 'neutral' | 'mixed';
}

export interface AIAnalysisResult {
    summary: SummaryResponse;
    actionItems: ActionItem[];
    decisions: Decision[];
    topics: Topic[];
    sentiment: SentimentAnalysis;
    suggestedTitle?: string;
}

export interface TranscribedSegment {
    speaker: string;
    text: string;
    timestampOffset: number;
}

export interface AudioTranscriptionResult {
    segments: TranscribedSegment[];
    analysis: AIAnalysisResult;
}

const SummarySchema = z.object({
    executive: z.string().min(1),
    detailed: z.string().min(1),
    bulletPoints: z.array(z.string()).min(1)
});

const ActionItemSchema = z.object({
    description: z.string(),
    assignee: z.string().nullable(),
    dueDate: z.string().nullable(),
    priority: z.enum(['high', 'medium', 'low'])
});

const DecisionSchema = z.object({
    description: z.string(),
    consensus: z.enum(['unanimous', 'majority', 'contested'])
});

const TopicSchema = z.object({
    name: z.string(),
    relevance: z.number().min(0).max(1)
});

const SentimentSchema = z.object({
    score: z.number().min(-1).max(1),
    magnitude: z.number().min(0).max(1),
    primaryEmotion: z.enum(['positive', 'negative', 'neutral', 'mixed'])
});

const AIAnalysisSchema = z.object({
    summary: SummarySchema,
    actionItems: z.array(ActionItemSchema),
    decisions: z.array(DecisionSchema),
    topics: z.array(TopicSchema),
    sentiment: SentimentSchema,
    suggestedTitle: z.string().optional()
});

const AudioTranscriptionSchema = z.object({
    segments: z.array(z.object({
        speaker: z.string().default('Speaker 1'),
        text: z.string(),
        timestampOffset: z.number().nonnegative().default(0),
    })),
    analysis: AIAnalysisSchema,
});

export class AIService {
    private model: GenerativeModel;
    private chatModel: GenerativeModel;

    constructor() {
        this.model = jsonModel;
        this.chatModel = textModel;
    }

    private buildPrompt(transcript: string): string {
        return `You are an expert meeting analyst. Analyze the following meeting transcript and return a JSON object.

TRANSCRIPT:
${transcript}

Return this exact JSON structure:
{
  "summary": {
    "executive": "2-3 sentence executive summary of the meeting",
    "detailed": "Detailed multi-paragraph summary of the meeting",
    "bulletPoints": ["Key point 1", "Key point 2", "Key point 3"]
  },
  "actionItems": [
    {
      "description": "Task description",
      "assignee": "Person name or null",
      "dueDate": "YYYY-MM-DD or null",
      "priority": "high"
    }
  ],
  "decisions": [
    {
      "description": "What was decided",
      "consensus": "unanimous"
    }
  ],
  "topics": [
    {
      "name": "Topic discussed",
      "relevance": 0.9
    }
  ],
  "sentiment": {
    "score": 0.5,
    "magnitude": 0.5,
    "primaryEmotion": "positive"
  },
  "suggestedTitle": "Meeting title suggestion"
}

IMPORTANT RULES:
- Base ALL content strictly on what is in the transcript. Do not invent information.
- priority must be one of: "high", "medium", "low"
- consensus must be one of: "unanimous", "majority", "contested"
- primaryEmotion must be one of: "positive", "negative", "neutral", "mixed"
- score ranges from -1.0 to 1.0, magnitude from 0.0 to 1.0
- Use null for unknown values, empty arrays [] if no items exist
- bulletPoints must have at least 1 item`;
    }

    async analyzeMeeting(transcript: string): Promise<AIAnalysisResult> {
        const prompt = this.buildPrompt(transcript);
        const result = await this.model.generateContent(prompt);
        const text = (await result.response).text();

        let parsed: any;
        try {
            parsed = JSON.parse(text);
        } catch {
            parsed = JSON.parse(this.extractJSON(text));
        }

        return AIAnalysisSchema.parse(parsed);
    }

    async transcribeAndAnalyzeAudio(audioBuffer: Buffer, mimeType: string): Promise<AudioTranscriptionResult> {
        const base64Audio = audioBuffer.toString('base64');
        const prompt = `Listen carefully to this meeting audio recording.
1. Transcribe the entire recording into chronological speaker-diarized segments ("Speaker 1", "Speaker 2", etc., or actual names if speakers introduce themselves). Include approximate timestampOffset in seconds from the start of the audio.
2. Analyze the meeting and produce the complete analysis object.

Return ONLY valid JSON matching this exact schema:
{
  "segments": [
    { "speaker": "Speaker 1", "text": "Spoken sentence(s)", "timestampOffset": 0 }
  ],
  "analysis": {
    "summary": {
      "executive": "2-3 sentence executive summary",
      "detailed": "Detailed multi-paragraph summary",
      "bulletPoints": ["Key point 1", "Key point 2"]
    },
    "actionItems": [
      { "description": "Task", "assignee": "Name or null", "dueDate": "YYYY-MM-DD or null", "priority": "medium" }
    ],
    "decisions": [
      { "description": "Decision", "consensus": "unanimous" }
    ],
    "topics": [
      { "name": "Topic", "relevance": 0.85 }
    ],
    "sentiment": {
      "score": 0.4,
      "magnitude": 0.6,
      "primaryEmotion": "positive"
    },
    "suggestedTitle": "Concise descriptive meeting title"
  }
}`;

        const result = await this.model.generateContent([
            prompt,
            {
                inlineData: {
                    data: base64Audio,
                    mimeType: mimeType || 'audio/webm',
                }
            }
        ]);

        const text = (await result.response).text();
        let parsed: any;
        try {
            parsed = JSON.parse(text);
        } catch {
            parsed = JSON.parse(this.extractJSON(text));
        }

        return AudioTranscriptionSchema.parse(parsed);
    }

    async chatWithMeeting(params: {
        title: string;
        transcript: string;
        summary?: SummaryResponse | null;
        actionItems?: any[];
        message: string;
        history?: { role: 'user' | 'assistant'; content: string }[];
    }): Promise<string> {
        const { title, transcript, summary, actionItems, message, history = [] } = params;

        const historyBlock = history.slice(-8)
            .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
            .join('\n');

        const prompt = `You are a helpful AI Meeting Assistant answering questions about a specific meeting.
Use ONLY the provided meeting context. If something was not discussed in the meeting, say so clearly. Keep answers concise, well-formatted in Markdown, and directly actionable.

MEETING TITLE: ${title}

${summary ? `EXECUTIVE SUMMARY:\n${summary.executive}\n` : ''}
${actionItems?.length ? `ACTION ITEMS:\n${actionItems.map((a) => `- ${a.description} (Assignee: ${a.assignee || 'Unassigned'}, Status: ${a.status || 'pending'})`).join('\n')}\n` : ''}
TRANSCRIPT:
${transcript || 'No transcript available.'}

${historyBlock ? `RECENT CONVERSATION:\n${historyBlock}\n` : ''}
USER QUESTION:
${message}`;

        const result = await this.chatModel.generateContent(prompt);
        return (await result.response).text();
    }

    private extractJSON(text: string): string {
        const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (fenceMatch && fenceMatch[1]) {
            return fenceMatch[1].trim();
        }
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            return jsonMatch[0];
        }
        throw new Error('No JSON found in response');
    }

    async generateQuickSummary(transcript: string): Promise<string> {
        try {
            const prompt = `Summarize this meeting in 2-3 sentences:\n\n${transcript}`;
            const result = await this.chatModel.generateContent(prompt);
            return (await result.response).text();
        } catch (error) {
            console.error('Quick summary failed:', error);
            return 'Summary generation failed. Please try again.';
        }
    }
}

export const aiService = new AIService();
