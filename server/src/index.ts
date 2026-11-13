import http from 'http';
import { createApp } from './app.js';
import { config } from './config/env.config.js';
import { databaseManager } from './config/database.js';

const startServer = async (): Promise<void> => {
  const app = createApp();
  const server = http.createServer(app);

  // Initialize Database Connection asynchronously
  await databaseManager.connect();

  server.listen(config.port, () => {
    console.log(`🚀 [Server] Keram Backend API running in ${config.env} mode on http://${config.host}:${config.port}`);
    console.log(`🩺 [Server] Health Check available at http://${config.host}:${config.port}/api/v1/health`);
  });

  // Graceful shutdown handling
  const shutdown = async (signal: string): Promise<void> => {
    console.log(`\n🛑 [Server] Received ${signal}. Initiating graceful shutdown...`);
    server.close(async () => {
      console.log('🔌 [Server] HTTP server closed');
      await databaseManager.disconnect();
      console.log('👋 [Server] Process terminated cleanly');
      process.exit(0);
    });

    // Force shutdown after timeout
    setTimeout(() => {
      console.error('⚠️ [Server] Forced shutdown timeout exceeded. Exiting immediately.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

startServer().catch((err) => {
  console.error('❌ [Server] Fatal startup error:', err);
  process.exit(1);
});
