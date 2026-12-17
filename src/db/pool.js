const { Pool } = require('pg');
const config = require('../config/env');

function buildPoolConfig() {
  if (config.db.connectionString) {
    const parsed = new URL(config.db.connectionString);
    const timeoutSec = Number(parsed.searchParams.get('connect_timeout')) || 10;
    return {
      host: parsed.hostname || config.db.host,
      port: Number(parsed.port) || config.db.port,
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')) || config.db.database,
      user: decodeURIComponent(parsed.username || config.db.user),
      password: parsed.password ? decodeURIComponent(parsed.password) : (config.db.password || ''),
      max: 15,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: timeoutSec * 1000,
    };
  }

  return {
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.db.user,
    password: config.db.password || '',
    max: 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };
}

const pool = new Pool(buildPoolConfig());

pool.on('error', (err) => {
  console.error('[V2-DB] Unexpected idle client error:', err.message);
});

module.exports = {
  pool,
  buildPoolConfig,
  query: (text, params) => pool.query(text, params),
};
