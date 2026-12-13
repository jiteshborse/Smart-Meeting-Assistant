import React, { useRef, useState, useEffect, useCallback } from 'react';

interface TranscriptSegment {
  id: string;
  speaker: string;
  text: string;
  timestamp: number;
  isFinal?: boolean;
}

interface VirtualTranscriptProps {
  segments: TranscriptSegment[];
  itemHeight?: number;
  containerHeight?: number;
  className?: string;
}

const ROW_HEIGHT = 80; // px per segment row
const OVERSCAN = 3;   // extra rows to render above/below viewport

/**
 * VirtualTranscript — renders only visible transcript segments, enabling
 * smooth scrolling through thousands of segments without performance degradation.
 */
export const VirtualTranscript: React.FC<VirtualTranscriptProps> = ({
  segments,
  itemHeight = ROW_HEIGHT,
  containerHeight = 400,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const totalHeight = segments.length * itemHeight;

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Auto-scroll to bottom when new segments arrive
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const isNearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 100;
    if (isNearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [segments.length]);

  // Compute visible window
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - OVERSCAN);
  const endIndex   = Math.min(
    segments.length - 1,
    Math.ceil((scrollTop + containerHeight) / itemHeight) + OVERSCAN
  );
  const visibleSegments = segments.slice(startIndex, endIndex + 1);

  const formatTime = (timestamp: number) => {
    const totalSeconds = Math.floor(timestamp / 1000);
    const mins = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const secs = (totalSeconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const getSpeakerColor = (speaker: string) => {
    const colors = [
      'text-blue-500', 'text-emerald-500', 'text-violet-500',
      'text-amber-500', 'text-rose-500', 'text-cyan-500',
    ];
    const index = parseInt(speaker.replace(/\D/g, '') || '1', 10) - 1;
    return colors[index % colors.length];
  };

  if (segments.length === 0) {
    return (
      <div className={`flex items-center justify-center h-32 text-muted-foreground text-sm ${className}`}>
        Transcript will appear here as you speak...
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className={`overflow-y-auto ${className}`}
      style={{ height: containerHeight }}
    >
      {/* Total height spacer */}
      <div style={{ height: totalHeight, position: 'relative' }}>
        {/* Visible rows only */}
        <div
          style={{
            position: 'absolute',
            top: startIndex * itemHeight,
            left: 0,
            right: 0,
          }}
        >
          {visibleSegments.map((seg, i) => {
            const absoluteIndex = startIndex + i;
            return (
              <div
                key={seg.id}
                className="flex gap-3 px-3 py-2 border-b border-border/50 hover:bg-muted/30 transition-colors"
                style={{ height: itemHeight, boxSizing: 'border-box' }}
              >
                {/* Timestamp */}
                <span className="text-xs text-muted-foreground mt-1 w-12 flex-shrink-0 font-mono">
                  {formatTime(seg.timestamp)}
                </span>

                <div className="flex-1 min-w-0">
                  {/* Speaker */}
                  <span className={`text-xs font-semibold ${getSpeakerColor(seg.speaker)} block mb-0.5`}>
                    {seg.speaker}
                  </span>
                  {/* Text */}
                  <p className="text-sm leading-snug truncate-2-lines">
                    {seg.text}
                    {!seg.isFinal && (
                      <span className="ml-1 inline-block w-1 h-3 bg-primary animate-pulse rounded-sm" />
                    )}
                  </p>
                </div>

                {/* Index for debugging */}
                <span className="text-[10px] text-muted-foreground/40 self-start mt-1">
                  #{absoluteIndex + 1}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
