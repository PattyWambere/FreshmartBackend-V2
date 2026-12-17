const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');
const { generateV2Code } = require('../utils/loyalty');

const router = express.Router();

router.use(requireAuth);

router.get('/suppliers', async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM v2_suppliers ORDER BY name ASC');
    return res.json({ suppliers: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/suppliers', requireRole('admin', 'manager', 'inventory_clerk'), async (req, res, next) => {
  try {
    const { code, name, contactPerson, phone, email, category, leadTimeDays } = req.body || {};
    if (!name || !contactPerson || !phone || !category) {
      return res.status(400).json({ error: 'name, contactPerson, phone, and category are required.' });
    }

    const supCode = code ? String(code).trim().toUpperCase() : generateV2Code('SUP');
    const result = await db.query(
      `INSERT INTO v2_suppliers (code, name, contact_person, phone, email, category, lead_time_days)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [supCode, String(name).trim(), String(contactPerson).trim(), String(phone).trim(), email || null, category, Number(leadTimeDays || 2)]
    );
    return res.status(201).json({ supplier: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Supplier code already exists.' });
    }
    return next(err);
  }
});

router.get('/purchase-orders', async (req, res, next) => {
  try {
    const { branchId, status } = req.query;
    const conditions = [];
    const params = [];

    if (branchId && branchId !== 'all') {
      params.push(Number(branchId));
      conditions.push(`po.branch_id = $${params.length}`);
    }
    if (status && status !== 'all') {
      params.push(String(status));
      conditions.push(`po.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await db.query(
      `SELECT po.*, b.name AS branch_name, b.code AS branch_code,
              s.name AS supplier_name, u.full_name AS created_by_name,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', poi.id,
                    'productId', poi.product_id,
                    'productName', p.name,
                    'sku', p.sku,
                    'quantity', poi.quantity,
                    'unitCost', poi.unit_cost,
                    'lineCost', poi.line_cost
                  )
                ) FILTER (WHERE poi.id IS NOT NULL),
                '[]'
              ) AS items
       FROM v2_purchase_orders po
       JOIN v2_branches b ON b.id = po.branch_id
       JOIN v2_suppliers s ON s.id = po.supplier_id
       JOIN v2_users u ON u.id = po.created_by
       LEFT JOIN v2_purchase_order_items poi ON poi.purchase_order_id = po.id
       LEFT JOIN v2_products p ON p.id = poi.product_id
       ${whereClause}
       GROUP BY po.id, b.name, b.code, s.name, u.full_name
       ORDER BY po.created_at DESC`,
      params
    );

    return res.json({ purchaseOrders: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/purchase-orders', requireRole('admin', 'manager', 'inventory_clerk'), async (req, res, next) => {
  const client = await db.pool.connect();
  try {
    const { branchId, supplierId, notes, items } = req.body || {};
    if (!branchId || !supplierId || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'branchId, supplierId, and at least one order item are required.' });
    }

    await client.query('BEGIN');

    let totalCost = 0;
    const preparedItems = [];
    for (const item of items) {
      const prodRes = await client.query('SELECT id, cost_price FROM v2_products WHERE id = $1', [Number(item.productId)]);
      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: `Product ID ${item.productId} not found.` });
      }
      const qty = Math.floor(Number(item.quantity));
      if (!Number.isFinite(qty) || qty <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Order item quantity must be positive.' });
      }
      const unitCost = item.unitCost != null ? Number(item.unitCost) : Number(prodRes.rows[0].cost_price);
      const lineCost = Number((unitCost * qty).toFixed(2));
      totalCost += lineCost;
      preparedItems.push({ productId: Number(item.productId), quantity: qty, unitCost, lineCost });
    }

    const poNumber = generateV2Code('PO');
    const poRes = await client.query(
      `INSERT INTO v2_purchase_orders (po_number, branch_id, supplier_id, created_by, status, total_cost, notes)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6)
       RETURNING *`,
      [poNumber, Number(branchId), Number(supplierId), req.user.id, Number(totalCost.toFixed(2)), notes || null]
    );
    const po = poRes.rows[0];

    for (const pi of preparedItems) {
      await client.query(
        `INSERT INTO v2_purchase_order_items (purchase_order_id, product_id, quantity, unit_cost, line_cost)
         VALUES ($1, $2, $3, $4, $5)`,
        [po.id, pi.productId, pi.quantity, pi.unitCost, pi.lineCost]
      );
    }

    await client.query('COMMIT');
    return res.status(201).json({ purchaseOrder: po });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

router.patch('/purchase-orders/:id/status', requireRole('admin', 'manager', 'inventory_clerk'), async (req, res, next) => {
  const client = await db.pool.connect();
  try {
    const poId = Number(req.params.id);
    const { status } = req.body || {};
    const validStatuses = ['approved', 'received', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${validStatuses.join(', ')}` });
    }

    await client.query('BEGIN');
    const poRes = await client.query('SELECT * FROM v2_purchase_orders WHERE id = $1 FOR UPDATE', [poId]);
    if (poRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Purchase order not found.' });
    }

    const po = poRes.rows[0];
    if (po.status === 'received' || po.status === 'cancelled') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Cannot change status from '${po.status}'.` });
    }

    // If marking as received, automatically increment the branch inventory
    if (status === 'received') {
      const itemsRes = await client.query(
        'SELECT product_id, quantity FROM v2_purchase_order_items WHERE purchase_order_id = $1',
        [poId]
      );
      for (const item of itemsRes.rows) {
        await client.query(
          `INSERT INTO v2_branch_inventory (branch_id, product_id, quantity, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (branch_id, product_id)
           DO UPDATE SET quantity = v2_branch_inventory.quantity + $3, updated_at = NOW()`,
          [po.branch_id, item.product_id, item.quantity]
        );
      }
    }

    const updatedRes = await client.query(
      `UPDATE v2_purchase_orders
       SET status = $1, received_at = CASE WHEN $1 = 'received' THEN NOW() ELSE received_at END
       WHERE id = $2
       RETURNING *`,
      [status, poId]
    );

    await client.query('COMMIT');
    return res.json({ purchaseOrder: updatedRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
