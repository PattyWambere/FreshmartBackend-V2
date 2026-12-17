const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config/env');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const inventoryRoutes = require('./routes/inventory');
const supplierRoutes = require('./routes/suppliers');
const customerRoutes = require('./routes/customers');
const salesRoutes = require('./routes/sales');
const reportRoutes = require('./routes/reports');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  if (config.nodeEnv !== 'test') {
    app.use(morgan('short'));
  }

  // Health endpoints for Docker, Jenkins, and Kubernetes liveness/readiness probes
  app.use('/health', healthRoutes);
  app.use(`${config.apiPrefix}/health`, healthRoutes);

  // V2 API routes
  app.use(`${config.apiPrefix}/auth`, authRoutes);
  app.use(`${config.apiPrefix}`, inventoryRoutes);
  app.use(`${config.apiPrefix}`, supplierRoutes);
  app.use(`${config.apiPrefix}/customers`, customerRoutes);
  app.use(`${config.apiPrefix}/sales`, salesRoutes);
  app.use(`${config.apiPrefix}/reports`, reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
