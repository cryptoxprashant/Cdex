import pg from "pg";

const { Pool } = pg;

export const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: false }
        : undefined
    })
  : null;

export async function initializeDatabase() {
  if (!pool) throw new Error("DATABASE_URL is not configured");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pairs (
      id BIGSERIAL PRIMARY KEY,
      chain TEXT NOT NULL,
      pair_address TEXT NOT NULL,
      token0_address TEXT,
      token1_address TEXT,
      token0_symbol TEXT,
      token1_symbol TEXT,
      token0_image_url TEXT,
      token1_image_url TEXT,
      liquidity_usd NUMERIC,
      liquidity_status TEXT DEFAULT 'unknown',
      price_usd NUMERIC,
      token0_price_usd NUMERIC,
      token1_price_usd NUMERIC,
      volume_24h_usd NUMERIC,
      price_change_24h NUMERIC,
      price_change_5m NUMERIC,
      price_change_1h NUMERIC,
      price_change_6h NUMERIC,
      buys_24h BIGINT,
      sells_24h BIGINT,
      fdv_usd NUMERIC,
      market_cap_usd NUMERIC,
      pair_created_at TIMESTAMPTZ,
      dex_id TEXT,
      pair_url TEXT,
      market_checked_at TIMESTAMPTZ,
      zero_liquidity_checks INTEGER NOT NULL DEFAULT 0,
      last_zero_liquidity_check_at TIMESTAMPTZ,
      zero_liquidity_since TIMESTAMPTZ,
      hidden_at TIMESTAMPTZ,
      first_seen TIMESTAMPTZ DEFAULT NOW(),
      last_updated TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(chain, pair_address)
    );

    -- Keep existing staging databases compatible with scanner metadata fields.
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS token0_image_url TEXT;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS token1_image_url TEXT;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS price_usd NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS token0_price_usd NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS token1_price_usd NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS volume_24h_usd NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS price_change_24h NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS price_change_5m NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS price_change_1h NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS price_change_6h NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS buys_24h BIGINT;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS sells_24h BIGINT;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS fdv_usd NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS market_cap_usd NUMERIC;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS pair_created_at TIMESTAMPTZ;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS dex_id TEXT;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS pair_url TEXT;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS market_checked_at TIMESTAMPTZ;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS zero_liquidity_checks INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS last_zero_liquidity_check_at TIMESTAMPTZ;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS zero_liquidity_since TIMESTAMPTZ;
    ALTER TABLE pairs ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

    CREATE INDEX IF NOT EXISTS pairs_chain_first_seen_idx
      ON pairs (chain, first_seen DESC);
    CREATE INDEX IF NOT EXISTS pairs_chain_liquidity_idx
      ON pairs (chain, liquidity_usd DESC NULLS LAST);
    CREATE INDEX IF NOT EXISTS pairs_public_visibility_idx
      ON pairs (hidden_at, first_seen DESC);

    CREATE TABLE IF NOT EXISTS premium_submissions (
      id BIGSERIAL PRIMARY KEY,
      chain TEXT NOT NULL,
      token_address TEXT NOT NULL,
      project_name TEXT,
      payment_status TEXT DEFAULT 'pending',
      review_status TEXT DEFAULT 'pending',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS community_memberships (
      id BIGSERIAL PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      payment_status TEXT DEFAULT 'pending',
      starts_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wallet_challenges (
      id BIGSERIAL PRIMARY KEY,
      nonce_hash TEXT NOT NULL UNIQUE,
      chain TEXT NOT NULL,
      wallet_address TEXT NOT NULL,
      message TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS wallet_challenges_lookup_idx
      ON wallet_challenges (chain, wallet_address, expires_at DESC);

    CREATE TABLE IF NOT EXISTS wallet_sessions (
      token_hash TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS wallet_sessions_expiry_idx
      ON wallet_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS payment_invoices (
      id UUID PRIMARY KEY,
      purpose TEXT NOT NULL,
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      token_contract TEXT NOT NULL,
      receiver_address TEXT NOT NULL,
      amount_atomic NUMERIC(78,0) NOT NULL,
      amount_display NUMERIC(20,6) NOT NULL,
      token_symbol TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      tx_hash TEXT,
      paid_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL,
      membership_expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    ALTER TABLE payment_invoices ADD COLUMN IF NOT EXISTS token_chain TEXT;
    ALTER TABLE payment_invoices ADD COLUMN IF NOT EXISTS token_address TEXT;

    CREATE INDEX IF NOT EXISTS payment_invoices_wallet_idx
      ON payment_invoices (wallet_address, chain, created_at DESC);

    CREATE TABLE IF NOT EXISTS community_messages (
      id BIGSERIAL PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      body TEXT NOT NULL,
      reply_to_id BIGINT REFERENCES community_messages(id),
      deleted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS community_messages_created_idx
      ON community_messages (created_at DESC) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS community_member_profiles (
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      nickname TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (wallet_address, chain),
      CONSTRAINT community_member_profiles_nickname_length CHECK (char_length(nickname) BETWEEN 2 AND 24)
    );
    CREATE INDEX IF NOT EXISTS community_member_profiles_nickname_idx
      ON community_member_profiles (lower(nickname));

    CREATE TABLE IF NOT EXISTS payment_events (
      id BIGSERIAL PRIMARY KEY,
      chain TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      event_index INTEGER NOT NULL,
      invoice_id UUID NOT NULL REFERENCES payment_invoices(id),
      wallet_address TEXT NOT NULL,
      amount_atomic NUMERIC(78,0) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(chain, tx_hash, event_index)
    );

    CREATE TABLE IF NOT EXISTS approved_tokens (
      chain TEXT NOT NULL,
      token_address TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','rejected','suspended')),
      token_name TEXT,
      submitted_by TEXT,
      reviewed_by TEXT,
      review_note TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (chain, token_address)
    );

    ALTER TABLE community_memberships
      ADD COLUMN IF NOT EXISTS token_chain TEXT;
    ALTER TABLE community_memberships
      ADD COLUMN IF NOT EXISTS token_address TEXT;
    ALTER TABLE community_messages
      ADD COLUMN IF NOT EXISTS token_chain TEXT;
    ALTER TABLE community_messages
      ADD COLUMN IF NOT EXISTS token_address TEXT;

    CREATE INDEX IF NOT EXISTS community_memberships_token_access_idx
      ON community_memberships (wallet_address, chain, token_chain, token_address, expires_at DESC);
    CREATE INDEX IF NOT EXISTS community_messages_token_room_idx
      ON community_messages (token_chain, token_address, created_at DESC)
      WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS moderation_events (
      id BIGSERIAL PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_key TEXT NOT NULL,
      note TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS advertising_orders (
      id UUID PRIMARY KEY,
      chain TEXT NOT NULL,
      token_address TEXT NOT NULL,
      package_code TEXT NOT NULL,
      amount_usd NUMERIC(20,6) NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      review_status TEXT NOT NULL DEFAULT 'pending',
      ad_text TEXT,
      destination_url TEXT,
      artwork_url TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS user_watchlist (
      id BIGSERIAL PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      pair_address TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS user_watchlist_identity_idx
      ON user_watchlist (lower(wallet_address), chain, lower(pair_address));

    CREATE INDEX IF NOT EXISTS user_watchlist_wallet_idx
      ON user_watchlist (lower(wallet_address), created_at DESC);

    CREATE TABLE IF NOT EXISTS price_alerts (
      id BIGSERIAL PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      chain TEXT NOT NULL,
      pair_address TEXT NOT NULL,
      condition TEXT NOT NULL CHECK (condition IN ('above','below')),
      target_price NUMERIC NOT NULL CHECK (target_price > 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','triggered','cancelled')),
      triggered_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS price_alerts_active_idx
      ON price_alerts (status, chain, lower(pair_address));

    CREATE TABLE IF NOT EXISTS user_notifications (
      id BIGSERIAL PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      alert_id BIGINT REFERENCES price_alerts(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS user_notifications_wallet_idx
      ON user_notifications (lower(wallet_address), created_at DESC);

    CREATE TABLE IF NOT EXISTS token_reports (
      id BIGSERIAL PRIMARY KEY,
      chain TEXT NOT NULL,
      token_address TEXT NOT NULL,
      reporter_wallet TEXT,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

  `);

  // Explicit idempotent migration: keep the room-approval table present on
  // existing staging databases even when their initial schema predates it.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS approved_tokens (
      chain TEXT NOT NULL,
      token_address TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','rejected','suspended')),
      token_name TEXT,
      submitted_by TEXT,
      reviewed_by TEXT,
      review_note TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (chain, token_address)
    );
  `);

  await pool.query("SELECT 1");
  console.log("CDEX database initialized");
}
