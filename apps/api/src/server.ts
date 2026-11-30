import { createApp } from './app';
import { env } from './config/env';
import { closeDbPool } from './db/pool';

const app = createApp();

const server = app.listen(env.port, () => {
  console.info(
    JSON.stringify({
      level: 'info',
      service: 'medicore-api',
      message: `MediCore API listening on port ${env.port}`,
    }),
  );
});

function shutdown(signal: string): void {
  console.info(
    JSON.stringify({
      level: 'info',
      service: 'medicore-api',
      message: `Received ${signal}, shutting down gracefully`,
    }),
  );
  server.close(async () => {
    await closeDbPool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
