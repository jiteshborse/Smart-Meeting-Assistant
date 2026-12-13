import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import * as Sentry from '@sentry/node';
import { logger, stream } from './lib/logger';
import { initSentry } from './lib/sentry';
import { performanceMonitor } from './middleware/monitoring';
import aiRoutes from './routes/ai.routes';
import calendarRoutes from './routes/calendar.routes';
import searchRoutes from './routes/search.routes';
import exportRoutes from './routes/export.routes';
import invitationRoutes from './routes/invitation.routes';
import meetingsRoutes from './routes/meetings.routes';
import healthRoutes from './routes/health.routes';
import jobRoutes from './routes/jobs.routes';
import { startWorkersIfRedisAvailable } from './queues/meeting.queue';

// Load environment variables FIRST
dotenv.config();

// Initialize Sentry (must be before express app)
initSentry();

const app = express();
const PORT = process.env.PORT || 3001;

// ─── Security ────────────────────────────────────────────────────────────────
app.use(cookieParser());
app.use(helmet());

// ─── Compression (gzip) ───────────────────────────────────────────────────────
app.use(compression({
    level: 6,
    threshold: 1024,
    filter: (req, res) => {
        const ct = res.getHeader('Content-Type') as string || '';
        if (ct.startsWith('audio/') || ct.startsWith('video/')) return false;
        return compression.filter(req, res);
    }
}));

// ─── CORS ────────────────────────────────────────────────────────────────────
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true
}));

// ─── HTTP Request Logging (Morgan → Winston) ──────────────────────────────────
app.use(morgan('combined', { stream }));

// ─── Performance monitoring (slow-request warnings) ──────────────────────────
app.use(performanceMonitor);

// ─── Rate limiting ───────────────────────────────────────────────────────────
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api', limiter);

// ─── Body parsing ────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/', healthRoutes);                // /health + /metrics
app.use('/api/meetings', meetingsRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api', searchRoutes);
app.use('/api/export', exportRoutes);
app.use('/api', invitationRoutes);
app.use('/api/jobs', jobRoutes);

// ─── API root ────────────────────────────────────────────────────────────────
app.get('/api', (_req: Request, res: Response) => {
    res.json({
        message: 'Smart Meeting Assistant API',
        version: '1.0.0',
        features: ['compression', 'redis-cache', 'pagination', 'monitoring'],
    });
});

// ─── Sentry error handler (must be AFTER routes) ─────────────────────────────
Sentry.setupExpressErrorHandler(app);

// ─── 404 handler ─────────────────────────────────────────────────────────────
app.use((req: Request, res: Response) => {
    logger.warn(`404 Not Found: ${req.method} ${req.url}`);
    res.status(404).json({ error: 'Not Found', message: `Cannot ${req.method} ${req.url}` });
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    logger.error(`Unhandled error: ${err.message}\n${err.stack}`);
    res.status(500).json({
        error: 'Internal Server Error',
        message: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
});

// ─── Start server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
    logger.info(`🚀 Server running on http://localhost:${PORT}`);
    logger.info(`📦 Compression: gzip level 6`);
    logger.info(`📊 Health check: http://localhost:${PORT}/health`);
    logger.info(`📈 Metrics: http://localhost:${PORT}/metrics`);
    startWorkersIfRedisAvailable().catch((err) => {
        logger.warn(`Queue startup skipped: ${err?.message || err}`);
    });
});
