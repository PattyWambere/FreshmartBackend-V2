const { signAccessToken, requireAuth, requireRole } = require('../../src/middleware/auth');

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('FreshMart V2 Auth Middleware', () => {
  test('requireAuth rejects requests without Bearer token', () => {
    const req = { headers: {} };
    const res = createMockRes();
    const next = jest.fn();

    requireAuth(req, res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  test('requireAuth attaches user payload for valid V2 JWT', () => {
    const token = signAccessToken({
      id: 7,
      email: 'cashier.kh@freshmart-v2.rw',
      role: 'cashier',
      branch_id: 1,
      full_name: 'Grace Uwase',
    });

    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = createMockRes();
    const next = jest.fn();

    requireAuth(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user.email).toBe('cashier.kh@freshmart-v2.rw');
    expect(req.user.role).toBe('cashier');
  });

  test('requireRole blocks disallowed roles with 403', () => {
    const middleware = requireRole('admin', 'manager');
    const req = { user: { id: 3, role: 'cashier' } };
    const res = createMockRes();
    const next = jest.fn();

    middleware(req, res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });
});
