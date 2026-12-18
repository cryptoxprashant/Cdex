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
if (!pool) {
throw new Error("DATABASE_URL is not configured");
}

await pool.query(`
CREATE TABLE IF NOT EXISTS pairs (
id BIGSERIAL PRIMARY KEY,
chain TEXT NOT NULL,
pair_address TEXT NOT NULL,
token0_address TEXT,
token1_address TEXT,
token0_symbol TEXT,
token1_symbol TEXT,
liquidity_usd NUMERIC,
liquidity_status TEXT DEFAULT 'unknown',
first_seen TIMESTAMPTZ DEFAULT NOW(),
last_updated TIMESTAMPTZ DEFAULT NOW(),
UNIQUE(chain, pair_address)
);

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
`);

await pool.query("SELECT 1");
console.log("CDEX database initialized");
}
