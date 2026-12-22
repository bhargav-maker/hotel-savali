import { env } from './config/env.js';
import { createApp } from './app.js';

const { app, close } = createApp();

const server = app.listen(env.PORT, () => {
  console.log(
    `[backend] Hotel Savali API listening on http://localhost:${env.PORT} (DB: ${env.DATABASE_PATH})`,
  );
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[backend] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    close();
    process.exit(0);
  });
  setTimeout(() => {
    close();
    process.exit(0);
  }, 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
