import http from 'node:http';
import { closeDbPool, isPostgresReady } from './db/pool';
import { listNotificationJobs } from './services/notificationQueue';

const WORKER_PORT = Number(process.env.WORKER_HEALTH_PORT ?? 4100);
const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_MS ?? 30_000);

let running = true;

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') {
    const dbReady = process.env.DATABASE_URL ? await isPostgresReady() : true;
    res.writeHead(dbReady ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        service: 'medicore-worker',
        status: running && dbReady ? 'ok' : 'degraded',
        queuedJobs: listNotificationJobs().length,
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end();
});

const timer = setInterval(() => {
  if (!running) return;
  const deadLetters = listNotificationJobs().filter(
    (j) => j.status === 'DEAD_LETTER',
  ).length;
  console.info(
    JSON.stringify({
      level: 'info',
      service: 'medicore-worker',
      action: 'heartbeat',
      deadLetters,
    }),
  );
}, POLL_INTERVAL_MS);

server.listen(WORKER_PORT, () => {
  console.info(
    JSON.stringify({
      level: 'info',
      service: 'medicore-worker',
      message: `Worker health server listening on ${WORKER_PORT}`,
    }),
  );
});

async function shutdown(signal: string): Promise<void> {
  running = false;
  clearInterval(timer);
  console.info(
    JSON.stringify({
      level: 'info',
      service: 'medicore-worker',
      message: `Worker shutting down on ${signal}`,
    }),
  );
  server.close(async () => {
    await closeDbPool();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
