-- FreshMart V2 Supermarket Management System (Kigali) Schema
-- All tables use the v2_ prefix to avoid conflicts with V1.

CREATE TABLE IF NOT EXISTS v2_branches (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  location VARCHAR(200) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(30) NOT NULL CHECK (role IN ('admin', 'manager', 'cashier', 'inventory_clerk')),
  branch_id INTEGER REFERENCES v2_branches(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_suppliers (
  id SERIAL PRIMARY KEY,
  code VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  email VARCHAR(150),
  category VARCHAR(80) NOT NULL,
  lead_time_days INTEGER NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_products (
  id SERIAL PRIMARY KEY,
  sku VARCHAR(40) UNIQUE NOT NULL,
  barcode VARCHAR(60) UNIQUE,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
  cost_price NUMERIC(12, 2) NOT NULL CHECK (cost_price >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 15 CHECK (reorder_level >= 0),
  supplier_id INTEGER REFERENCES v2_suppliers(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_branch_inventory (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES v2_branches(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES v2_products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, product_id)
);

CREATE TABLE IF NOT EXISTS v2_customers (
  id SERIAL PRIMARY KEY,
  loyalty_code VARCHAR(30) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) UNIQUE NOT NULL,
  email VARCHAR(150),
  tier VARCHAR(20) NOT NULL DEFAULT 'Bronze' CHECK (tier IN ('Bronze', 'Silver', 'Gold')),
  points_balance INTEGER NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  total_spent NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_sales (
  id SERIAL PRIMARY KEY,
  receipt_number VARCHAR(50) UNIQUE NOT NULL,
  branch_id INTEGER NOT NULL REFERENCES v2_branches(id),
  cashier_id INTEGER NOT NULL REFERENCES v2_users(id),
  customer_id INTEGER REFERENCES v2_customers(id) ON DELETE SET NULL,
  payment_method VARCHAR(30) NOT NULL CHECK (payment_method IN ('cash', 'momo', 'card')),
  subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  points_earned INTEGER NOT NULL DEFAULT 0,
  points_redeemed INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_sale_items (
  id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES v2_sales(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES v2_products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS v2_loyalty_transactions (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES v2_customers(id) ON DELETE CASCADE,
  sale_id INTEGER REFERENCES v2_sales(id) ON DELETE SET NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('earn', 'redeem', 'adjust')),
  points INTEGER NOT NULL,
  description VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS v2_purchase_orders (
  id SERIAL PRIMARY KEY,
  po_number VARCHAR(40) UNIQUE NOT NULL,
  branch_id INTEGER NOT NULL REFERENCES v2_branches(id),
  supplier_id INTEGER NOT NULL REFERENCES v2_suppliers(id),
  created_by INTEGER NOT NULL REFERENCES v2_users(id),
  status VARCHAR(25) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'received', 'cancelled')),
  total_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  received_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS v2_purchase_order_items (
  id SERIAL PRIMARY KEY,
  purchase_order_id INTEGER NOT NULL REFERENCES v2_purchase_orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES v2_products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(12, 2) NOT NULL CHECK (unit_cost >= 0),
  line_cost NUMERIC(12, 2) NOT NULL CHECK (line_cost >= 0)
);

CREATE INDEX IF NOT EXISTS idx_v2_sales_branch_date ON v2_sales (branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_v2_inventory_branch ON v2_branch_inventory (branch_id, product_id);
CREATE INDEX IF NOT EXISTS idx_v2_po_branch_status ON v2_purchase_orders (branch_id, status);
