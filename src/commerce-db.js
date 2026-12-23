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

    ALTER TABLE commerce_orders
      ADD COLUMN IF NOT EXISTS authorization_verified BOOLEAN NOT NULL DEFAULT FALSE;

    ALTER TABLE community_memberships
      ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved'
        CHECK (review_status IN ('pending','approved','rejected'));
    ALTER TABLE community_memberships ADD COLUMN IF NOT EXISTS review_note TEXT;
    ALTER TABLE community_memberships ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
    ALTER TABLE community_memberships ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS commerce_placements (
      id UUID PRIMARY KEY,
      order_id UUID NOT NULL REFERENCES commerce_orders(id) ON DELETE CASCADE,
      placement_type TEXT NOT NULL
        CHECK (placement_type IN ('banner','premium_banner','token_booster','premium_information')),
      chain TEXT,
      token_address TEXT,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ends_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active','revoked','expired')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS commerce_placements_active_idx
      ON commerce_placements (placement_type, starts_at, ends_at)
      WHERE status='active';
    CREATE INDEX IF NOT EXISTS commerce_placements_token_idx
      ON commerce_placements (chain, token_address, placement_type, ends_at)
      WHERE status='active';

    CREATE TABLE IF NOT EXISTS banner_waitlist (
      id UUID PRIMARY KEY,
      contact_email TEXT NOT NULL,
      project_name TEXT NOT NULL,
      token_symbol TEXT NOT NULL DEFAULT '',
      product_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting','offered','accepted','expired','cancelled')),
      offered_at TIMESTAMPTZ,
      offer_expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE banner_waitlist ADD COLUMN IF NOT EXISTS token_symbol TEXT NOT NULL DEFAULT '';
    ALTER TABLE banner_waitlist ALTER COLUMN product_code DROP NOT NULL;
    ALTER TABLE banner_waitlist DROP CONSTRAINT IF EXISTS banner_waitlist_product_code_check;
    ALTER TABLE banner_waitlist ALTER COLUMN product_code SET NOT NULL;
    ALTER TABLE banner_waitlist ADD CONSTRAINT banner_waitlist_product_code_check CHECK (
      product_code IN (
        'banner_standard_1d','banner_standard_3d','banner_premium_15d',
        'front_featured_1d','front_featured_3d','front_featured_7d',
        'extended_featured_1d','extended_featured_3d','extended_featured_7d'
      )
    );

    CREATE INDEX IF NOT EXISTS banner_waitlist_queue_idx
      ON banner_waitlist (created_at ASC)
      WHERE status='waiting';

    CREATE UNIQUE INDEX IF NOT EXISTS payment_invoices_one_pending_commerce_order_idx
      ON payment_invoices (commerce_order_id)
      WHERE commerce_order_id IS NOT NULL AND status='pending';
  `);
  console.log("CDEX commerce order schema initialized");
}
