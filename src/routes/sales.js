const express = require('express');
const db = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const {
  calculatePointsEarned,
  calculateRedemption,
  determineLoyaltyTier,
  generateV2Code,
} = require('../utils/loyalty');

const router = express.Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { branchId, limit = 30 } = req.query;
    const params = [];
    let whereClause = '';
    if (branchId && branchId !== 'all') {
      params.push(Number(branchId));
      whereClause = `WHERE s.branch_id = $${params.length}`;
    }
    params.push(Math.min(100, Math.max(1, Number(limit) || 30)));

    const result = await db.query(
      `SELECT s.*, b.name AS branch_name, b.code AS branch_code,
              u.full_name AS cashier_name, c.full_name AS customer_name, c.loyalty_code
       FROM v2_sales s
       JOIN v2_branches b ON b.id = s.branch_id
       JOIN v2_users u ON u.id = s.cashier_id
       LEFT JOIN v2_customers c ON c.id = s.customer_id
       ${whereClause}
       ORDER BY s.created_at DESC
       LIMIT $${params.length}`,
      params
    );
    return res.json({ sales: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const saleId = Number(req.params.id);
    const saleRes = await db.query(
      `SELECT s.*, b.name AS branch_name, b.code AS branch_code,
              u.full_name AS cashier_name, c.full_name AS customer_name, c.loyalty_code
       FROM v2_sales s
       JOIN v2_branches b ON b.id = s.branch_id
       JOIN v2_users u ON u.id = s.cashier_id
       LEFT JOIN v2_customers c ON c.id = s.customer_id
       WHERE s.id = $1`,
      [saleId]
    );
    if (saleRes.rows.length === 0) {
      return res.status(404).json({ error: 'Sale receipt not found.' });
    }

    const itemsRes = await db.query(
      `SELECT si.*, p.sku, p.name AS product_name, p.unit
       FROM v2_sale_items si
       JOIN v2_products p ON p.id = si.product_id
       WHERE si.sale_id = $1`,
      [saleId]
    );

    return res.json({ sale: { ...saleRes.rows[0], items: itemsRes.rows } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  const client = await db.pool.connect();
  try {
    const { branchId, customerId, paymentMethod, redeemPoints = 0, items } = req.body || {};
    const validPaymentMethods = ['cash', 'momo', 'card'];

    if (!branchId || !validPaymentMethods.includes(paymentMethod)) {
      return res.status(400).json({ error: 'branchId and valid paymentMethod (cash, momo, card) are required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required for POS checkout.' });
    }

    // Normalize and sort by productId to avoid lock-order deadlocks
    const normalizedItems = items
      .map((i) => ({ productId: Number(i.productId), quantity: Math.floor(Number(i.quantity)) }))
      .sort((a, b) => a.productId - b.productId);

    for (const item of normalizedItems) {
      if (!Number.isFinite(item.productId) || !Number.isFinite(item.quantity) || item.quantity <= 0) {
        return res.status(400).json({ error: 'Each item requires a valid productId and positive quantity.' });
      }
    }

    await client.query('BEGIN');

    const branchRes = await client.query('SELECT id, name, code FROM v2_branches WHERE id = $1', [Number(branchId)]);
    if (branchRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Selected Kigali branch not found.' });
    }

    let subtotal = 0;
    const lineItems = [];

    for (const item of normalizedItems) {
      const invRes = await client.query(
        `SELECT bi.id, bi.quantity AS stock_qty, p.name, p.sku, p.selling_price
         FROM v2_branch_inventory bi
         JOIN v2_products p ON p.id = bi.product_id
         WHERE bi.branch_id = $1 AND bi.product_id = $2
         FOR UPDATE OF bi`,
        [Number(branchId), item.productId]
      );

      if (invRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: `Product ID ${item.productId} is not stocked in this branch.` });
      }

      const row = invRes.rows[0];
      if (row.stock_qty < item.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Insufficient stock for ${row.name} (${row.sku}): available ${row.stock_qty}, requested ${item.quantity}.`,
        });
      }

      const unitPrice = Number(row.selling_price);
      const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
      subtotal += lineTotal;
      lineItems.push({
        productId: item.productId,
        productName: row.name,
        sku: row.sku,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
      });

      await client.query(
        'UPDATE v2_branch_inventory SET quantity = quantity - $1, updated_at = NOW() WHERE id = $2',
        [item.quantity, row.id]
      );
    }

    subtotal = Number(subtotal.toFixed(2));
    let pointsUsed = 0;
    let discountAmount = 0;
    let pointsEarned = 0;
    let customerRow = null;

    if (customerId) {
      const custRes = await client.query('SELECT * FROM v2_customers WHERE id = $1 FOR UPDATE', [Number(customerId)]);
      if (custRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Loyalty customer not found.' });
      }
      customerRow = custRes.rows[0];
      const redemption = calculateRedemption(redeemPoints, customerRow.points_balance, subtotal);
      pointsUsed = redemption.pointsUsed;
      discountAmount = redemption.discountAmount;
    }

    const totalAmount = Number(Math.max(0, subtotal - discountAmount).toFixed(2));
    if (customerRow) {
      pointsEarned = calculatePointsEarned(totalAmount);
    }

    const receiptNumber = generateV2Code('RCP');
    const saleRes = await client.query(
      `INSERT INTO v2_sales
         (receipt_number, branch_id, cashier_id, customer_id, payment_method, subtotal, discount_amount, total_amount, points_earned, points_redeemed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        receiptNumber,
        Number(branchId),
        req.user.id,
        customerRow ? customerRow.id : null,
        paymentMethod,
        subtotal,
        discountAmount,
        totalAmount,
        pointsEarned,
        pointsUsed,
      ]
    );
    const sale = saleRes.rows[0];

    for (const li of lineItems) {
      await client.query(
        `INSERT INTO v2_sale_items (sale_id, product_id, quantity, unit_price, line_total)
         VALUES ($1, $2, $3, $4, $5)`,
        [sale.id, li.productId, li.quantity, li.unitPrice, li.lineTotal]
      );
    }

    if (customerRow) {
      const newPoints = customerRow.points_balance - pointsUsed + pointsEarned;
      const newTotalSpent = Number(customerRow.total_spent) + totalAmount;
      const newTier = determineLoyaltyTier(newTotalSpent);

      await client.query(
        `UPDATE v2_customers
         SET points_balance = $1, total_spent = $2, tier = $3
         WHERE id = $4`,
        [newPoints, newTotalSpent, newTier, customerRow.id]
      );

      if (pointsUsed > 0) {
        await client.query(
          `INSERT INTO v2_loyalty_transactions (customer_id, sale_id, type, points, description)
           VALUES ($1, $2, 'redeem', $3, $4)`,
          [customerRow.id, sale.id, -pointsUsed, `Redeemed at POS (${receiptNumber})`]
        );
      }
      if (pointsEarned > 0) {
        await client.query(
          `INSERT INTO v2_loyalty_transactions (customer_id, sale_id, type, points, description)
           VALUES ($1, $2, 'earn', $3, $4)`,
          [customerRow.id, sale.id, pointsEarned, `Earned from purchase (${receiptNumber})`]
        );
      }
    }

    await client.query('COMMIT');
    return res.status(201).json({
      sale: {
        ...sale,
        branch_name: branchRes.rows[0].name,
        branch_code: branchRes.rows[0].code,
        items: lineItems,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
