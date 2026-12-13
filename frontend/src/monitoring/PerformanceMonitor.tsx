import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Gauge, AlertTriangle } from 'lucide-react';

interface PerformanceMetrics {
    fps: number;
    memory: {
        usedJSHeapSize: number;
        totalJSHeapSize: number;
        jsHeapSizeLimit: number;
    };
    timing: {
        domInteractive: number;
        domComplete: number;
        loadEventEnd: number;
    };
}

export const PerformanceMonitor: React.FC<{ show?: boolean }> = ({ show = false }) => {
    const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
    const [fps, setFps] = useState(60);

    useEffect(() => {
        if (!show) return;

        // FPS monitoring
        let frameCount = 0;
        let lastTime = performance.now();

        const measureFPS = () => {
            frameCount++;
            const now = performance.now();
            const delta = now - lastTime;

            if (delta >= 1000) {
                const currentFps = Math.round((frameCount * 1000) / delta);
                setFps(currentFps);
                frameCount = 0;
                lastTime = now;
            }

            requestAnimationFrame(measureFPS);
        };

        requestAnimationFrame(measureFPS);

        // Memory and timing metrics
        const updateMetrics = () => {
            if ('performance' in window && 'memory' in performance) {
                const perf = performance as any;
                setMetrics({
                    fps,
                    memory: perf.memory,
                    timing: {
                        domInteractive: performance.timing.domInteractive,
                        domComplete: performance.timing.domComplete,
                        loadEventEnd: performance.timing.loadEventEnd,
                    }
                });
            }
        };

        updateMetrics();
        const interval = setInterval(updateMetrics, 2000);

        return () => clearInterval(interval);
    }, [show]);

    if (!show || !metrics) return null;

    const getFpsColor = () => {
        if (fps >= 55) return 'bg-green-500';
        if (fps >= 30) return 'bg-yellow-500';
        return 'bg-red-500';
    };

    const formatBytes = (bytes: number) => {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
    };

    return (
        <Card className="fixed bottom-4 right-4 w-80 shadow-lg z-50">
            <CardHeader className="py-3">
                <CardTitle className="text-sm flex items-center justify-between">
                    <span className="flex items-center gap-2">
                        <Gauge className="h-4 w-4" />
                        Performance Monitor
                    </span>
                    <Badge variant="outline" className={getFpsColor()}>
                        {fps} FPS
                    </Badge>
                </CardTitle>
            </CardHeader>
            <CardContent className="py-2 text-xs space-y-2">
                {/* Memory Usage */}
                <div className="space-y-1">
                    <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Memory Usage</span>
                        <span>
                            {metrics.memory ? formatBytes(metrics.memory.usedJSHeapSize) : 'N/A'}
                        </span>
                    </div>
                    {metrics.memory && (
                        <div className="w-full bg-muted rounded-full h-1.5">
                            <div
                                className="bg-primary rounded-full h-1.5"
                                style={{
                                    width: `${(metrics.memory.usedJSHeapSize / metrics.memory.jsHeapSizeLimit) * 100}%`
                                }}
                            />
                        </div>
                    )}
                </div>

                {/* Load Times */}
                <div className="grid grid-cols-2 gap-2">
                    <div>
                        <div className="text-muted-foreground">DOM Interactive</div>
                        <div className="font-mono">
                            {(metrics.timing.domInteractive / 1000).toFixed(2)}s
                        </div>
                    </div>
                    <div>
                        <div className="text-muted-foreground">Load Complete</div>
                        <div className="font-mono">
                            {(metrics.timing.loadEventEnd / 1000).toFixed(2)}s
                        </div>
                    </div>
                </div>

                {/* Warning for low performance */}
                {fps < 30 && (
                    <div className="flex items-center gap-2 text-yellow-600 bg-yellow-50 dark:bg-yellow-950/50 p-2 rounded">
                        <AlertTriangle className="h-4 w-4" />
                        <span className="text-xs">Low performance detected</span>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};