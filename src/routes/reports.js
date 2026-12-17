const express = require('express');
const db = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/daily', async (req, res, next) => {
  try {
    const targetDate = req.query.date || new Date().toISOString().slice(0, 10);
    const branchId = req.query.branchId;

    const params = [targetDate];
    let branchFilter = '';
    if (branchId && branchId !== 'all') {
      params.push(Number(branchId));
      branchFilter = `AND s.branch_id = $${params.length}`;
    }

    const summaryRes = await db.query(
      `SELECT COUNT(*)::int AS transaction_count,
              COALESCE(SUM(s.total_amount), 0)::numeric(14,2) AS total_revenue,
              COALESCE(AVG(s.total_amount), 0)::numeric(12,2) AS avg_basket,
              COALESCE(SUM(s.discount_amount), 0)::numeric(12,2) AS total_discounts
       FROM v2_sales s
       WHERE DATE(s.created_at) = $1::date ${branchFilter}`,
      params
    );

    const paymentRes = await db.query(
      `SELECT s.payment_method,
              COUNT(*)::int AS count,
              COALESCE(SUM(s.total_amount), 0)::numeric(14,2) AS revenue
       FROM v2_sales s
       WHERE DATE(s.created_at) = $1::date ${branchFilter}
       GROUP BY s.payment_method
       ORDER BY revenue DESC`,
      params
    );

    const branchParams = [];
    let invBranchFilter = '';
    if (branchId && branchId !== 'all') {
      branchParams.push(Number(branchId));
      invBranchFilter = `AND bi.branch_id = $1`;
    }

    const lowStockRes = await db.query(
      `SELECT COUNT(*)::int AS low_stock_count
       FROM v2_branch_inventory bi
       JOIN v2_products p ON p.id = bi.product_id
       WHERE p.is_active = TRUE AND bi.quantity <= p.reorder_level ${invBranchFilter}`,
      branchParams
    );

    return res.json({
      date: targetDate,
      summary: {
        ...summaryRes.rows[0],
        low_stock_count: lowStockRes.rows[0]?.low_stock_count || 0,
      },
      paymentBreakdown: paymentRes.rows,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/branches', async (req, res, next) => {
  try {
    const targetDate = req.query.date || new Date().toISOString().slice(0, 10);
    const result = await db.query(
      `SELECT b.id, b.code, b.name, b.location,
              COUNT(s.id)::int AS transaction_count,
              COALESCE(SUM(s.total_amount), 0)::numeric(14,2) AS total_revenue
       FROM v2_branches b
       LEFT JOIN v2_sales s
         ON s.branch_id = b.id AND DATE(s.created_at) = $1::date
       GROUP BY b.id, b.code, b.name, b.location
       ORDER BY b.id ASC`,
      [targetDate]
    );
    return res.json({ date: targetDate, branches: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/top-products', async (req, res, next) => {
  try {
    const targetDate = req.query.date || new Date().toISOString().slice(0, 10);
    const branchId = req.query.branchId;
    const params = [targetDate];
    let branchFilter = '';
    if (branchId && branchId !== 'all') {
      params.push(Number(branchId));
      branchFilter = `AND s.branch_id = $${params.length}`;
    }

    const result = await db.query(
      `SELECT p.id, p.sku, p.name, p.category,
              SUM(si.quantity)::int AS units_sold,
              SUM(si.line_total)::numeric(14,2) AS revenue
       FROM v2_sale_items si
       JOIN v2_sales s ON s.id = si.sale_id
       JOIN v2_products p ON p.id = si.product_id
       WHERE DATE(s.created_at) = $1::date ${branchFilter}
       GROUP BY p.id, p.sku, p.name, p.category
       ORDER BY revenue DESC
       LIMIT 10`,
      params
    );
    return res.json({ date: targetDate, topProducts: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const targetDate = req.query.date || new Date().toISOString().slice(0, 10);
    const result = await db.query(
      `SELECT s.receipt_number, b.code AS branch_code, u.full_name AS cashier,
              s.payment_method, s.subtotal, s.discount_amount, s.total_amount, s.created_at
       FROM v2_sales s
       JOIN v2_branches b ON b.id = s.branch_id
       JOIN v2_users u ON u.id = s.cashier_id
       WHERE DATE(s.created_at) = $1::date
       ORDER BY s.created_at DESC`,
      [targetDate]
    );

    const header = 'receipt_number,branch_code,cashier,payment_method,subtotal,discount_amount,total_amount,created_at';
    const lines = result.rows.map((r) =>
      [
        r.receipt_number,
        r.branch_code,
        `"${String(r.cashier).replace(/"/g, '""')}"`,
        r.payment_method,
        r.subtotal,
        r.discount_amount,
        r.total_amount,
        new Date(r.created_at).toISOString(),
      ].join(',')
    );

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="v2-freshmart-sales-${targetDate}.csv"`);
    return res.send([header, ...lines].join('\n'));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
