import { Request, Response, NextFunction } from 'express';
import { logger } from '../lib/logger';

interface MetricsCollector {
    histogram: (name: string, value: number, tags?: Record<string, string>) => void;
}

declare global {
    // eslint-disable-next-line no-var
    var metrics: MetricsCollector | undefined;
}

export const performanceMonitor = (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();

    res.on('finish', () => {
        const duration = Date.now() - start;
        const message = `${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`;

        if (duration > 1000) {
            logger.warn(`Slow request: ${message}`);
        } else if (res.statusCode >= 400) {
            logger.error(`Error: ${message}`);
        } else {
            logger.http(message);
        }

        if (globalThis.metrics) {
            globalThis.metrics.histogram('http_request_duration_ms', duration, {
                method: req.method,
                route: req.route?.path || req.path,
                status: res.statusCode.toString(),
            });
        }
    });

    next();
};
