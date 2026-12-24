import { config } from './config/env.js';
import { createServerApp } from './app.js';

async function main() {
  const server = await createServerApp(config);

  console.log(
    `[krikbuzz-live] Server listening on http://localhost:${server.port} (db=${server.db.kind}, pubsub=${server.pubsub.kind})`,
  );

  const shutdown = async (signal: string) => {
    console.log(`[krikbuzz-live] Received ${signal}, shutting down cleanly...`);
    try {
      await server.close();
      process.exit(0);
    } catch (err) {
      console.error('[krikbuzz-live] Shutdown error:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[krikbuzz-live] Fatal startup error:', err);
  process.exit(1);
});
