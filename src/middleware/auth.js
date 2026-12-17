const jwt = require('jsonwebtoken');
const config = require('../config/env');

/**
 * Signs a V2 JWT access token for an authenticated FreshMart staff member.
 */
function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      branchId: user.branch_id,
      fullName: user.full_name,
      version: 'v2',
    },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

/**
 * Express middleware requiring a valid Bearer JWT token.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required (V2 Bearer token missing).' });
  }

  const token = header.slice(7).trim();
  try {
    const payload = jwt.verify(token, config.jwt.secret);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      branchId: payload.branchId,
      fullName: payload.fullName,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired V2 authentication token.' });
  }
}

/**
 * Express middleware enforcing one of the allowed staff roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires role [${allowedRoles.join(', ')}], current role is '${req.user.role}'.`,
      });
    }
    return next();
  };
}

module.exports = {
  signAccessToken,
  requireAuth,
  requireRole,
};
