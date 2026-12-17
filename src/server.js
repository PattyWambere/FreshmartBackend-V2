const config = require('./config/env');
const { createApp } = require('./app');
const { initDatabase } = require('./db/init');
const { pool } = require('./db/pool');

async function start() {
  await initDatabase();
  const app = createApp();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[V2-API] FreshMart V2 Backend listening on port ${config.port} (${config.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`[V2-API] Received ${signal}. Closing server gracefully for zero-downtime rollout...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('[V2-API] Failed to start server:', err);
  process.exit(1);
});
