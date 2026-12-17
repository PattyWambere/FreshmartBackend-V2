const express = require('express');
const db = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { generateV2Code } = require('../utils/loyalty');

const router = express.Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { search } = req.query;
    const params = [];
    let whereClause = '';
    if (search) {
      params.push(`%${String(search).trim()}%`);
      whereClause = 'WHERE full_name ILIKE $1 OR phone ILIKE $1 OR loyalty_code ILIKE $1';
    }
    const result = await db.query(
      `SELECT * FROM v2_customers ${whereClause} ORDER BY total_spent DESC, id ASC`,
      params
    );
    return res.json({ customers: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { fullName, phone, email } = req.body || {};
    if (!fullName || !phone) {
      return res.status(400).json({ error: 'fullName and phone are required.' });
    }

    const loyaltyCode = generateV2Code('LOY');
    const result = await db.query(
      `INSERT INTO v2_customers (loyalty_code, full_name, phone, email)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [loyaltyCode, String(fullName).trim(), String(phone).trim(), email ? String(email).trim() : null]
    );
    return res.status(201).json({ customer: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A loyalty customer with this phone already exists.' });
    }
    return next(err);
  }
});

router.get('/:id/transactions', async (req, res, next) => {
  try {
    const customerId = Number(req.params.id);
    const result = await db.query(
      `SELECT lt.*, s.receipt_number
       FROM v2_loyalty_transactions lt
       LEFT JOIN v2_sales s ON s.id = lt.sale_id
       WHERE lt.customer_id = $1
       ORDER BY lt.created_at DESC
       LIMIT 50`,
      [customerId]
    );
    return res.json({ transactions: result.rows });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
