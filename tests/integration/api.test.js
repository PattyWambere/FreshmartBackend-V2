const request = require('supertest');
const bcrypt = require('bcryptjs');

const mockClient = {
  query: jest.fn(),
  release: jest.fn(),
};

jest.mock('../../src/db/pool', () => ({
  query: jest.fn(),
  pool: {
    connect: jest.fn(() => Promise.resolve(mockClient)),
    end: jest.fn(),
  },
}));

const db = require('../../src/db/pool');
const { createApp } = require('../../src/app');
const { signAccessToken } = require('../../src/middleware/auth');

describe('FreshMart V2 REST API Integration Tests', () => {
  const app = createApp();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('GET /api/v2/health returns healthy service metadata', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    const res = await request(app).get('/api/v2/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('v2-freshmart-backend');
  });

  test('POST /api/v2/auth/login authenticates valid credentials and returns JWT', async () => {
    const hash = await bcrypt.hash('FreshMartV2!2026', 6);
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          full_name: 'Aline Mukamana',
          email: 'admin@freshmart-v2.rw',
          password_hash: hash,
          role: 'admin',
          branch_id: 1,
          branch_name: 'FreshMart Kigali Heights',
          branch_code: 'V2-KGL-KH',
          is_active: true,
          created_at: new Date().toISOString(),
        },
      ],
    });

    const res = await request(app)
      .post('/api/v2/auth/login')
      .send({ email: 'admin@freshmart-v2.rw', password: 'FreshMartV2!2026' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('admin@freshmart-v2.rw');
  });

  test('POST /api/v2/auth/register is disabled (404)', async () => {
    const res = await request(app)
      .post('/api/v2/auth/register')
      .send({ fullName: 'Test User', email: 't@freshmart-v2.rw', password: 'password123' });

    expect(res.status).toBe(404);
  });

  test('POST /api/v2/auth/users lets manager register cashier with default password123', async () => {
    const managerToken = signAccessToken({
      id: 2,
      email: 'manager.km@freshmart-v2.rw',
      role: 'manager',
      branch_id: 2,
      full_name: 'Eric Habimana',
    });

    db.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 9,
            full_name: 'Diane Uwera',
            email: 'diane@freshmart-v2.rw',
            role: 'cashier',
            branch_id: 2,
            is_active: true,
            created_at: new Date().toISOString(),
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ name: 'FreshMart Kimironko', code: 'V2-KGL-KM' }],
      });

    const res = await request(app)
      .post('/api/v2/auth/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: 'Diane Uwera',
        email: 'diane@freshmart-v2.rw',
        role: 'cashier',
        branchId: 2,
      });

    expect(res.status).toBe(201);
    expect(res.body.defaultPasswordUsed).toBe(true);
    expect(res.body.user.email).toBe('diane@freshmart-v2.rw');
    expect(res.body.user.branchName).toBe('FreshMart Kimironko');
  });

  test('POST /api/v2/auth/users forbids manager from creating admin', async () => {
    const managerToken = signAccessToken({
      id: 2,
      email: 'manager.km@freshmart-v2.rw',
      role: 'manager',
      branch_id: 2,
      full_name: 'Eric Habimana',
    });

    const res = await request(app)
      .post('/api/v2/auth/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: 'Unauthorized Admin',
        email: 'bad@freshmart-v2.rw',
        role: 'admin',
      });

    expect(res.status).toBe(403);
  });

  test('POST /api/v2/products enforces RBAC for cashier role', async () => {
    const cashierToken = signAccessToken({
      id: 3,
      email: 'cashier.kh@freshmart-v2.rw',
      role: 'cashier',
      branch_id: 1,
      full_name: 'Grace Uwase',
    });

    const res = await request(app)
      .post('/api/v2/products')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ sku: 'V2-SKU-999', name: 'Test Milk', category: 'Dairy', costPrice: 500, sellingPrice: 800 });

    expect(res.status).toBe(403);
  });

  test('POST /api/v2/sales executes atomic checkout and generates V2 receipt', async () => {
    const cashierToken = signAccessToken({
      id: 3,
      email: 'cashier.kh@freshmart-v2.rw',
      role: 'cashier',
      branch_id: 1,
      full_name: 'Grace Uwase',
    });

    mockClient.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 1, name: 'FreshMart Kigali Heights', code: 'V2-KGL-KH' }] }) // branch check
      .mockResolvedValueOnce({
        rows: [{ id: 10, stock_qty: 20, name: 'Inyange Fresh Milk 1L', sku: 'V2-SKU-1001', selling_price: '1500.00' }],
      }) // inventory lock
      .mockResolvedValueOnce({}) // decrement inventory
      .mockResolvedValueOnce({
        rows: [
          {
            id: 55,
            receipt_number: 'V2-RCP-TEST',
            branch_id: 1,
            cashier_id: 3,
            payment_method: 'momo',
            subtotal: '3000.00',
            discount_amount: '0.00',
            total_amount: '3000.00',
            points_earned: 0,
            points_redeemed: 0,
            created_at: new Date().toISOString(),
          },
        ],
      }) // insert sale
      .mockResolvedValueOnce({}) // insert sale item
      .mockResolvedValueOnce({}); // COMMIT

    const res = await request(app)
      .post('/api/v2/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        branchId: 1,
        paymentMethod: 'momo',
        items: [{ productId: 1, quantity: 2 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.sale.receipt_number).toBe('V2-RCP-TEST');
    expect(res.body.sale.total_amount).toBe('3000.00');
  });
});
