require('dotenv').config();

const config = {
  port: Number(process.env.PORT) || 5002,
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    connectionString: process.env.DATABASE_URL || '',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'FreshMart-V2',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'v2-freshmart-kigali-dev-secret',
    expiresIn: process.env.JWT_EXPIRES_IN || '12h',
  },
  corsOrigin: process.env.CORS_ORIGIN || '*',
  apiPrefix: '/api/v2',
};

module.exports = config;
