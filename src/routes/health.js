const express = require('express');
const db = require('../db/pool');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    await db.query('SELECT 1');
    return res.json({
      status: 'ok',
      service: 'v2-freshmart-backend',
      version: '2.0.0',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(503).json({
      status: 'degraded',
      service: 'v2-freshmart-backend',
      version: '2.0.0',
      database: 'disconnected',
      error: err.message,
    });
  }
});

module.exports = router;
