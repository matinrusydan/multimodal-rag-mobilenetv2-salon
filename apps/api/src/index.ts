import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { startTelegramPolling } from './services/TelegramPollingService';

const app = createApp();

if (!process.env.VERCEL) {
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info(`API berjalan di http://${env.HOST}:${env.PORT}`);
  });

  const stopTelegramPolling = startTelegramPolling();

  const shutdown = () => {
    stopTelegramPolling();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export default app;
