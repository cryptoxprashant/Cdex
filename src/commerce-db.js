import { pool } from "./db.js";

export async function initializeCommerceDatabase() {
  if (!pool) throw new Error("DATABASE_URL is not configured");
  await pool.query(`
    ALTER TABLE payment_invoices
      ADD COLUMN IF NOT EXISTS commerce_order_id UUID;

    CREATE TABLE IF NOT EXISTS commerce_orders (
      id UUID PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      wallet_chain TEXT NOT NULL,
      product_code TEXT NOT NULL,
      product_label TEXT NOT NULL,
      amount_usd NUMERIC(20,6) NOT NULL CHECK (amount_usd > 0),
      payment_status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN ('unpaid','paid','refunded','cancelled')),
      review_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (review_status IN ('pending','approved','rejected')),
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      review_note TEXT,
      reviewed_by TEXT,
      reviewed_at TIMESTAMPTZ,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS commerce_orders_wallet_idx
      ON commerce_orders (wallet_address, wallet_chain, created_at DESC);
    CREATE INDEX IF NOT EXISTS commerce_orders_admin_idx
      ON commerce_orders (payment_status, review_status, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS payment_invoices_one_pending_commerce_order_idx
      ON payment_invoices (commerce_order_id)
      WHERE commerce_order_id IS NOT NULL AND status='pending';
  `);
  console.log("CDEX commerce order schema initialized");
}
