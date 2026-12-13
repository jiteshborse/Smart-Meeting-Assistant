import { Router, Request, Response } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import os from 'os';

const router = Router();

// ─── /health — detailed service health check ─────────────────────────────────
router.get('/health', async (_req: Request, res: Response) => {
    const healthcheck: any = {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: Math.round(process.uptime()),
        environment: process.env.NODE_ENV,
        version: '1.0.0',
        services: {
            database: false,
            redis: false,
            storage: false,
        },
        system: {
            memory: process.memoryUsage(),
            cpu: os.loadavg(),
            hostname: os.hostname(),
            platform: os.platform(),
            nodeVersion: process.version,
        },
    };

    // ── Database check ──
    try {
        const { error } = await supabaseAdmin
            .from('meetings')
            .select('id', { count: 'exact', head: true })
            .limit(1);
        healthcheck.services.database = !error;
    } catch {
        healthcheck.services.database = false;
    }

    // ── Redis check (optional — doesn't fail health if not running) ──
    try {
        const { cacheGet } = await import('../lib/cache');
        await cacheGet('__health_ping__');
        healthcheck.services.redis = true;
    } catch {
        healthcheck.services.redis = false;
    }

    // ── Storage check ──
    try {
        const { error } = await supabaseAdmin
            .storage
            .from('meeting-recordings')
            .list('', { limit: 1 });
        healthcheck.services.storage = !error;
    } catch {
        healthcheck.services.storage = false;
    }

    const isHealthy = healthcheck.services.database; // Only DB is critical
    healthcheck.status = isHealthy ? 'healthy' : 'degraded';

    return res.status(isHealthy ? 200 : 503).json(healthcheck);
});

// ─── /metrics — Prometheus-compatible plaintext metrics ──────────────────────
router.get('/metrics', (_req: Request, res: Response) => {
    const mem = process.memoryUsage();
    const lines = [
        '# HELP process_uptime_seconds Process uptime in seconds',
        '# TYPE process_uptime_seconds gauge',
        `process_uptime_seconds ${process.uptime().toFixed(2)}`,
        '',
        '# HELP process_heap_bytes Node.js heap memory',
        '# TYPE process_heap_bytes gauge',
        `process_heap_used_bytes ${mem.heapUsed}`,
        `process_heap_total_bytes ${mem.heapTotal}`,
        `process_rss_bytes ${mem.rss}`,
        '',
        '# HELP node_version Node.js version info',
        '# TYPE node_version gauge',
        `node_version_info{version="${process.version}"} 1`,
    ];

    res.set('Content-Type', 'text/plain; version=0.0.4');
    return res.send(lines.join('\n'));
});

export default router;