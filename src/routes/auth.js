const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/pool');
const { requireAuth, requireRole, signAccessToken } = require('../middleware/auth');

const router = express.Router();

const DEFAULT_STAFF_PASSWORD = 'password123';
const ALL_ROLES = ['admin', 'manager', 'cashier', 'inventory_clerk'];
const MANAGER_ASSIGNABLE_ROLES = ['manager', 'cashier', 'inventory_clerk'];

function sanitizeUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    branchId: row.branch_id,
    branchName: row.branch_name || null,
    branchCode: row.branch_code || null,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const result = await db.query(
      `SELECT u.*, b.name AS branch_name, b.code AS branch_code
       FROM v2_users u
       LEFT JOIN v2_branches b ON b.id = u.branch_id
       WHERE u.email = $1`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Account is deactivated. Contact HQ Admin.' });
    }

    const valid = await bcrypt.compare(String(password), user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signAccessToken(user);
    return res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT u.id, u.full_name, u.email, u.role, u.branch_id, u.is_active, u.created_at,
              b.name AS branch_name, b.code AS branch_code
       FROM v2_users u
       LEFT JOIN v2_branches b ON b.id = u.branch_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.json({ user: sanitizeUser(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

router.get('/users', requireAuth, requireRole('admin', 'manager'), async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT u.id, u.full_name, u.email, u.role, u.branch_id, u.is_active, u.created_at,
              b.name AS branch_name, b.code AS branch_code
       FROM v2_users u
       LEFT JOIN v2_branches b ON b.id = u.branch_id
       ORDER BY u.id ASC`
    );
    return res.json({ users: result.rows.map(sanitizeUser) });
  } catch (err) {
    return next(err);
  }
});

router.post('/users', requireAuth, requireRole('admin', 'manager'), async (req, res, next) => {
  try {
    const { fullName, email, password, role, branchId } = req.body || {};
    if (!fullName || !email || !ALL_ROLES.includes(role)) {
      return res.status(400).json({ error: 'fullName, email, and a valid role are required.' });
    }

    if (req.user.role === 'manager' && !MANAGER_ASSIGNABLE_ROLES.includes(role)) {
      return res.status(403).json({ error: 'Managers cannot create Admin accounts.' });
    }

    const rawPassword = password && String(password).trim() ? String(password) : DEFAULT_STAFF_PASSWORD;
    if (rawPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const insertRes = await db.query(
      `INSERT INTO v2_users (full_name, email, password_hash, role, branch_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, full_name, email, role, branch_id, is_active, created_at`,
      [String(fullName).trim(), normalizedEmail, passwordHash, role, branchId ? Number(branchId) : null]
    );

    const userRow = insertRes.rows[0];
    if (userRow.branch_id) {
      const branchRes = await db.query('SELECT name, code FROM v2_branches WHERE id = $1', [userRow.branch_id]);
      userRow.branch_name = branchRes.rows[0]?.name || null;
      userRow.branch_code = branchRes.rows[0]?.code || null;
    }

    return res.status(201).json({
      user: sanitizeUser(userRow),
      defaultPasswordUsed: !(password && String(password).trim()),
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email already exists.' });
    }
    return next(err);
  }
});

router.patch('/users/:id/status', requireAuth, requireRole('admin', 'manager'), async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    const { isActive } = req.body || {};

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive boolean is required.' });
    }
    if (targetId === req.user.id && !isActive) {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    const existing = await db.query('SELECT id, role FROM v2_users WHERE id = $1', [targetId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Staff account not found.' });
    }
    if (req.user.role === 'manager' && existing.rows[0].role === 'admin') {
      return res.status(403).json({ error: 'Managers cannot modify Admin accounts.' });
    }

    const updated = await db.query(
      `UPDATE v2_users SET is_active = $1 WHERE id = $2
       RETURNING id, full_name, email, role, branch_id, is_active, created_at`,
      [isActive, targetId]
    );
    return res.json({ user: sanitizeUser(updated.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

router.use((req, res) => {
  res.status(404).json({ error: `V2 auth endpoint not found: ${req.method} ${req.originalUrl}` });
});

module.exports = router;
