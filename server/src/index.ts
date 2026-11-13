import http from 'http';
import { createApp } from './app.js';
import { config } from './config/env.config.js';
import { databaseManager } from './config/database.js';

export const startServer = async (): Promise<http.Server> => {
  console.log(`\n🌴 [Kerala Tourism] Starting Keram Backend API (${config.env} mode)...`);

  // 1. Initial Database Connection (Fail Fast: Failure prevents accepting requests)
  try {
    await databaseManager.connect();
  } catch (err) {
    console.error('💥 [Server] Fatal Error: Database initialization failed. Server will not start.');
    throw err;
  }

  // 2. Initialize Express Application
  const app = createApp();
  const server = http.createServer(app);

  // 3. Start HTTP Server
  await new Promise<void>((resolve) => {
    server.listen(config.port, () => {
      console.log(`🚀 [Server] HTTP Server listening on port ${config.port}`);
      console.log(`🩺 [Server] Health Check available at: http://${config.clientUrl.includes('localhost') ? 'localhost' : '...'}:${config.port}/api/v1/health`);
      resolve();
    });
  });

  // 4. Graceful Shutdown Handlers
  let isShuttingDown = false;
  const gracefulShutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`\n🛑 [Server] Received ${signal}. Initiating graceful shutdown sequence...`);

    server.close(async () => {
      console.log('🔌 [Server] HTTP server stopped accepting new connections');
      try {
        await databaseManager.disconnect();
        console.log('👋 [Server] Graceful shutdown completed cleanly');
        process.exit(0);
      } catch (err) {
        console.error('❌ [Server] Error during database disconnection:', err);
        process.exit(1);
      }
    });

    // Enforce hard timeout for hung connections
    setTimeout(() => {
      console.error('⚠️ [Server] Shutdown timeout exceeded (10s). Forcing process exit.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  return server;
};

// Start server if executed directly
if (process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('❌ [Server] Process aborted due to startup error:', err.message);
    process.exit(1);
  });
}
