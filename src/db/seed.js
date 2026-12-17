const bcrypt = require('bcryptjs');

/**
 * Seeds initial Kigali branches, staff accounts, suppliers, products,
 * per-branch inventory, and loyalty customers idempotently.
 */
async function seedDatabase(client) {
  const branches = [
    ['V2-KGL-KH', 'FreshMart Kigali Heights', 'KG 7 Ave, Kigali Heights', '+250 788 100 001'],
    ['V2-KGL-KM', 'FreshMart Kimironko', 'KG 11 Ave, Kimironko Market Rd', '+250 788 100 002'],
    ['V2-KGL-NB', 'FreshMart Nyabugogo', 'KN 1 Rd, Nyabugogo Hub', '+250 788 100 003'],
  ];

  for (const b of branches) {
    await client.query(
      `INSERT INTO v2_branches (code, name, location, phone)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO NOTHING`,
      b
    );
  }

  const branchRows = await client.query('SELECT id, code FROM v2_branches');
  const branchMap = Object.fromEntries(branchRows.rows.map((r) => [r.code, r.id]));

  const defaultHash = await bcrypt.hash('FreshMartV2!2026', 10);
  const users = [
    ['Aline Mukamana', 'admin@freshmart-v2.rw', defaultHash, 'admin', branchMap['V2-KGL-KH']],
    ['Eric Habimana', 'manager.km@freshmart-v2.rw', defaultHash, 'manager', branchMap['V2-KGL-KM']],
    ['Grace Uwase', 'cashier.kh@freshmart-v2.rw', defaultHash, 'cashier', branchMap['V2-KGL-KH']],
    ['Jean Paul Nshimiyimana', 'inventory@freshmart-v2.rw', defaultHash, 'inventory_clerk', branchMap['V2-KGL-NB']],
  ];

  for (const u of users) {
    await client.query(
      `INSERT INTO v2_users (full_name, email, password_hash, role, branch_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      u
    );
  }

  const suppliers = [
    ['V2-SUP-01', 'Inyange Industries Ltd', 'Patrick Mugisha', '+250 788 200 101', 'orders@inyange.rw', 'Dairy & Beverages', 1],
    ['V2-SUP-02', 'Kigali Fresh Produce Co-op', 'Diane Irakoze', '+250 788 200 102', 'supply@kigalifresh.rw', 'Produce', 1],
    ['V2-SUP-03', 'Bakhresa Grain Millers RW', 'Samuel Nkurunziza', '+250 788 200 103', 'sales@bakhresa.rw', 'Staples & Grains', 3],
    ['V2-SUP-04', 'Rwanda Hygiene & Home Care', 'Claudine Mutoni', '+250 788 200 104', 'orders@rwandahome.rw', 'Household', 2],
  ];

  for (const s of suppliers) {
    await client.query(
      `INSERT INTO v2_suppliers (code, name, contact_person, phone, email, category, lead_time_days)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (code) DO NOTHING`,
      s
    );
  }

  const supRows = await client.query('SELECT id, code FROM v2_suppliers');
  const supMap = Object.fromEntries(supRows.rows.map((r) => [r.code, r.id]));

  const products = [
    ['V2-SKU-1001', '616110010001', 'Inyange Fresh Milk 1L', 'Dairy & Beverages', 'carton', 1100, 1500, 25, supMap['V2-SUP-01']],
    ['V2-SKU-1002', '616110010002', 'Inyange Drinking Water 500ml (Pack 12)', 'Dairy & Beverages', 'pack', 3200, 4200, 20, supMap['V2-SUP-01']],
    ['V2-SKU-1003', '616110010003', 'Musanze Irish Potatoes 5kg', 'Produce', 'bag', 2800, 3800, 15, supMap['V2-SUP-02']],
    ['V2-SKU-1004', '616110010004', 'Rwandan Avocados (4 Pack)', 'Produce', 'pack', 1200, 1800, 18, supMap['V2-SUP-02']],
    ['V2-SKU-1005', '616110010005', 'Azam Wheat Flour 2kg', 'Staples & Grains', 'bag', 2100, 2800, 20, supMap['V2-SUP-03']],
    ['V2-SKU-1006', '616110010006', 'Kigali Long Grain Rice 5kg', 'Staples & Grains', 'bag', 5800, 7500, 15, supMap['V2-SUP-03']],
    ['V2-SKU-1007', '616110010007', 'FreshMart Pure Honey 500g', 'Pantry', 'jar', 3500, 4900, 10, supMap['V2-SUP-02']],
    ['V2-SKU-1008', '616110010008', 'Kigali Laundry Detergent 1kg', 'Household', 'pack', 1900, 2600, 12, supMap['V2-SUP-04']],
  ];

  for (const p of products) {
    await client.query(
      `INSERT INTO v2_products (sku, barcode, name, category, unit, cost_price, selling_price, reorder_level, supplier_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (sku) DO NOTHING`,
      p
    );
  }

  const prodRows = await client.query('SELECT id, sku FROM v2_products');
  const branchIds = Object.values(branchMap);

  for (const branchId of branchIds) {
    for (let idx = 0; idx < prodRows.rows.length; idx += 1) {
      const prod = prodRows.rows[idx];
      // Give one item deliberately lower stock on one branch to showcase low-stock alerts
      const qty = idx === 6 && branchId === branchMap['V2-KGL-NB'] ? 6 : 45 + idx * 5;
      await client.query(
        `INSERT INTO v2_branch_inventory (branch_id, product_id, quantity)
         VALUES ($1, $2, $3)
         ON CONFLICT (branch_id, product_id) DO NOTHING`,
        [branchId, prod.id, qty]
      );
    }
  }

  const customers = [
    ['V2-LOY-001', 'Chantal Uwimana', '+250 788 550 001', 'chantal@example.rw', 'Gold', 420, 420000],
    ['V2-LOY-002', 'Olivier Bizimana', '+250 788 550 002', 'olivier@example.rw', 'Silver', 180, 180000],
    ['V2-LOY-003', 'Sandrine Ingabire', '+250 788 550 003', 'sandrine@example.rw', 'Bronze', 65, 65000],
  ];

  for (const c of customers) {
    await client.query(
      `INSERT INTO v2_customers (loyalty_code, full_name, phone, email, tier, points_balance, total_spent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (loyalty_code) DO NOTHING`,
      c
    );
  }
}

module.exports = { seedDatabase };
