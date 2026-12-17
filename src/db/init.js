const fs = require('fs');
const path = require('path');
const { pool } = require('./pool');
const { seedDatabase } = require('./seed');

/**
 * Applies the V2 PostgreSQL schema and runs idempotent seed data.
 * Retries connection so containerized startup waits gracefully for Postgres.
 */
async function initDatabase({ retries = 10, delayMs = 2000 } = {}) {
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      await client.query(schemaSql);
      await seedDatabase(client);
      await client.query('COMMIT');
      console.log('[V2-DB] Schema initialized and seed data verified.');
      return;
    } catch (err) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }
      if (attempt === retries) {
        throw err;
      }
      console.warn(`[V2-DB] Connection attempt ${attempt}/${retries} failed (${err.message}). Retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } finally {
      if (client) {
        client.release();
      }
    }
  }
}

if (require.main === module) {
  initDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[V2-DB] Initialization failed:', err);
      process.exit(1);
    });
}

module.exports = { initDatabase };
