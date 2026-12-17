const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/branches', async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM v2_branches ORDER BY id ASC');
    return res.json({ branches: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/products', async (req, res, next) => {
  try {
    const { search, category } = req.query;
    const conditions = ['p.is_active = TRUE'];
    const params = [];

    if (search) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length} OR p.barcode ILIKE $${params.length})`);
    }
    if (category && category !== 'all') {
      params.push(String(category));
      conditions.push(`p.category = $${params.length}`);
    }

    const result = await db.query(
      `SELECT p.*, s.name AS supplier_name
       FROM v2_products p
       LEFT JOIN v2_suppliers s ON s.id = p.supplier_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.name ASC`,
      params
    );
    return res.json({ products: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/products', requireRole('admin', 'manager', 'inventory_clerk'), async (req, res, next) => {
  const client = await db.pool.connect();
  try {
    const { sku, barcode, name, category, unit, costPrice, sellingPrice, reorderLevel, supplierId, initialStock } =
      req.body || {};

    if (!sku || !name || !category || costPrice == null || sellingPrice == null) {
      return res.status(400).json({ error: 'sku, name, category, costPrice, and sellingPrice are required.' });
    }

    await client.query('BEGIN');
    const prodRes = await client.query(
      `INSERT INTO v2_products (sku, barcode, name, category, unit, cost_price, selling_price, reorder_level, supplier_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        String(sku).trim().toUpperCase(),
        barcode ? String(barcode).trim() : null,
        String(name).trim(),
        String(category).trim(),
        unit || 'pcs',
        Number(costPrice),
        Number(sellingPrice),
        Number(reorderLevel ?? 15),
        supplierId ? Number(supplierId) : null,
      ]
    );
    const product = prodRes.rows[0];

    // Initialize inventory rows across all active Kigali branches
    const branches = await client.query('SELECT id FROM v2_branches WHERE is_active = TRUE');
    const qty = Math.max(0, Math.floor(Number(initialStock) || 0));
    for (const b of branches.rows) {
      await client.query(
        `INSERT INTO v2_branch_inventory (branch_id, product_id, quantity)
         VALUES ($1, $2, $3)
         ON CONFLICT (branch_id, product_id) DO NOTHING`,
        [b.id, product.id, qty]
      );
    }

    await client.query('COMMIT');
    return res.status(201).json({ product });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Product SKU or barcode already exists.' });
    }
    return next(err);
  } finally {
    client.release();
  }
});

router.get('/inventory', async (req, res, next) => {
  try {
    const { branchId, lowStockOnly } = req.query;
    const params = [];
    const conditions = ['p.is_active = TRUE'];

    if (branchId && branchId !== 'all') {
      params.push(Number(branchId));
      conditions.push(`bi.branch_id = $${params.length}`);
    }
    if (lowStockOnly === 'true') {
      conditions.push('bi.quantity <= p.reorder_level');
    }

    const result = await db.query(
      `SELECT bi.id, bi.branch_id, b.code AS branch_code, b.name AS branch_name,
              bi.product_id, p.sku, p.barcode, p.name AS product_name, p.category,
              p.unit, p.cost_price, p.selling_price, p.reorder_level,
              bi.quantity, (bi.quantity <= p.reorder_level) AS is_low_stock,
              bi.updated_at
       FROM v2_branch_inventory bi
       JOIN v2_branches b ON b.id = bi.branch_id
       JOIN v2_products p ON p.id = bi.product_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY is_low_stock DESC, b.id ASC, p.name ASC`,
      params
    );

    return res.json({ inventory: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/inventory/adjust', requireRole('admin', 'manager', 'inventory_clerk'), async (req, res, next) => {
  try {
    const { branchId, productId, delta } = req.body || {};
    if (!branchId || !productId || delta == null) {
      return res.status(400).json({ error: 'branchId, productId, and delta are required.' });
    }

    const parsedDelta = Math.trunc(Number(delta));
    if (!Number.isFinite(parsedDelta) || parsedDelta === 0) {
      return res.status(400).json({ error: 'delta must be a non-zero integer.' });
    }

    const existing = await db.query(
      'SELECT quantity FROM v2_branch_inventory WHERE branch_id = $1 AND product_id = $2',
      [Number(branchId), Number(productId)]
    );

    const currentQty = existing.rows[0]?.quantity ?? 0;
    const nextQty = currentQty + parsedDelta;
    if (nextQty < 0) {
      return res.status(400).json({ error: `Insufficient stock: current quantity is ${currentQty}.` });
    }

    const updated = await db.query(
      `INSERT INTO v2_branch_inventory (branch_id, product_id, quantity, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (branch_id, product_id)
       DO UPDATE SET quantity = v2_branch_inventory.quantity + $4, updated_at = NOW()
       RETURNING *`,
      [Number(branchId), Number(productId), nextQty, parsedDelta]
    );

    return res.json({ inventoryItem: updated.rows[0] });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
