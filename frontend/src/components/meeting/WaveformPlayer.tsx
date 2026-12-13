import React, { useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { Button } from '../ui/button';
import { Play, Pause, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { formatDuration } from '../../lib/utils';

interface WaveformPlayerProps {
    audioUrl: string;
    seekToSeconds?: number | null;
    onTimeUpdate?: (seconds: number) => void;
    audioRef?: React.RefObject<HTMLAudioElement | null>;
}

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
    audioUrl,
    seekToSeconds,
    onTimeUpdate,
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const wavesurferRef = useRef<WaveSurfer | null>(null);
    const onTimeUpdateRef = useRef(onTimeUpdate);

    useEffect(() => {
        onTimeUpdateRef.current = onTimeUpdate;
    }, [onTimeUpdate]);

    const [isReady, setIsReady] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [isMuted, setIsMuted] = useState(false);
    const [fallbackError, setFallbackError] = useState(false);

    useEffect(() => {
        if (!containerRef.current || !audioUrl) return;

        const ws = WaveSurfer.create({
            container: containerRef.current,
            waveColor: 'rgba(99, 102, 241, 0.35)',
            progressColor: '#4f46e5',
            cursorColor: '#6366f1',
            cursorWidth: 2,
            barWidth: 2,
            barGap: 2,
            barRadius: 2,
            height: 64,
            normalize: true,
        });

        ws.load(audioUrl).catch(() => {
            setFallbackError(true);
        });

        ws.on('load', () => {
            setIsReady(false);
            setFallbackError(false);
        });

        ws.on('ready', () => {
            setIsReady(true);
            setDuration(Math.floor(ws.getDuration()));
        });

        ws.on('timeupdate', (time) => {
            setCurrentTime(Math.floor(time));
            onTimeUpdateRef.current?.(time);
        });

        ws.on('play', () => setIsPlaying(true));
        ws.on('pause', () => setIsPlaying(false));
        ws.on('finish', () => setIsPlaying(false));
        ws.on('error', () => setFallbackError(true));

        wavesurferRef.current = ws;

        return () => {
            ws.destroy();
            wavesurferRef.current = null;
        };
    }, [audioUrl]);

    useEffect(() => {
        if (seekToSeconds !== undefined && seekToSeconds !== null && wavesurferRef.current && isReady) {
            wavesurferRef.current.setTime(Math.max(0, seekToSeconds));
            wavesurferRef.current.play();
        }
    }, [seekToSeconds, isReady]);

    const togglePlay = () => {
        wavesurferRef.current?.playPause();
    };

    const skip = (delta: number) => {
        if (!wavesurferRef.current) return;
        const next = Math.max(0, Math.min(wavesurferRef.current.getDuration(), wavesurferRef.current.getCurrentTime() + delta));
        wavesurferRef.current.setTime(next);
    };

    const cycleSpeed = () => {
        const speeds = [1, 1.25, 1.5, 2];
        const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
        setPlaybackRate(next);
        wavesurferRef.current?.setPlaybackRate(next);
    };

    const toggleMute = () => {
        if (!wavesurferRef.current) return;
        const next = !isMuted;
        wavesurferRef.current.setMuted(next);
        setIsMuted(next);
    };

    if (fallbackError) {
        return (
            <audio controls className="w-full" src={audioUrl}>
                Your browser does not support the audio element.
            </audio>
        );
    }

    return (
        <div className="space-y-3">
            <div
                ref={containerRef}
                className="w-full rounded-lg bg-muted/30 px-2 py-2 cursor-pointer"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                    <Button
                        variant="default"
                        size="icon"
                        className="h-9 w-9 rounded-full"
                        onClick={togglePlay}
                        disabled={!isReady}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => skip(-10)}
                        disabled={!isReady}
                        title="Back 10s"
                    >
                        <RotateCcw className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => skip(10)}
                        disabled={!isReady}
                        title="Forward 10s"
                    >
                        <RotateCw className="h-4 w-4" />
                    </Button>

                    <span className="text-xs font-mono text-muted-foreground ml-2 tabular-nums">
                        {formatDuration(currentTime)} / {formatDuration(duration)}
                    </span>
                </div>

                <div className="flex items-center gap-1.5">
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs font-mono"
                        onClick={cycleSpeed}
                        disabled={!isReady}
                    >
                        {playbackRate}x
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={toggleMute}
                        disabled={!isReady}
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                    >
                        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </Button>
                </div>
            </div>
        </div>
    );
};
