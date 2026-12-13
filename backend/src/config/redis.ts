import net from 'net';
import dotenv from 'dotenv';

dotenv.config();

const redisUrlString = process.env.REDIS_URL || 'redis://localhost:6379';

function parseRedisConnection(urlStr: string) {
    try {
        const url = new URL(urlStr);
        return {
            host: url.hostname || 'localhost',
            port: url.port ? parseInt(url.port, 10) : 6379,
            username: url.username || undefined,
            password: url.password || undefined,
            maxRetriesPerRequest: null as null,
            enableReadyCheck: false,
        };
    } catch {
        return {
            host: 'localhost',
            port: 6379,
            maxRetriesPerRequest: null as null,
            enableReadyCheck: false,
        };
    }
}

export const bullConnectionOptions = parseRedisConnection(redisUrlString);

/**
 * Fast TCP probe to check whether Redis is reachable without hanging or spamming logs.
 */
export async function isRedisReachable(timeoutMs = 500): Promise<boolean> {
    if (process.env.DISABLE_REDIS === 'true') return false;

    return new Promise((resolve) => {
        const socket = new net.Socket();
        let settled = false;

        const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            socket.destroy();
            resolve(ok);
        };

        socket.setTimeout(timeoutMs);
        socket.once('connect', () => finish(true));
        socket.once('timeout', () => finish(false));
        socket.once('error', () => finish(false));
        socket.connect(bullConnectionOptions.port, bullConnectionOptions.host);
    });
}
