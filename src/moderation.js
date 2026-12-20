import crypto from "node:crypto";
import { pool } from "./db.js";
import { requireWalletSession } from "./payments.js";
import { registerCommerceRoutes } from "./commerce.js";

function requireAdmin(req, res, next) {
  const expected = process.env.CDEX_ADMIN_TOKEN;
  if (!expected) return res.status(503).json({ error: "Admin access is not configured" });
  const supplied = String(req.headers.authorization || "");
  const a = Buffer.from(supplied);
  const b = Buffer.from("Bearer " + expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Admin authentication required" });
  }
  req.adminActor = "configured-admin";
  next();
}

let commerceSchemaPromise;
async function ensureCommerceSchema(req, res, next) {
  try {
    if (!commerceSchemaPromise) {
      commerceSchemaPromise = pool.query(`
        ALTER TABLE payment_invoices ADD COLUMN IF NOT EXISTS commerce_order_id UUID;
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
          authorization_verified BOOLEAN NOT NULL DEFAULT FALSE,
          reviewed_by TEXT,
          reviewed_at TIMESTAMPTZ,
          paid_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE commerce_orders ADD COLUMN IF NOT EXISTS authorization_verified BOOLEAN NOT NULL DEFAULT FALSE;
        CREATE INDEX IF NOT EXISTS commerce_orders_wallet_idx
          ON commerce_orders (wallet_address, wallet_chain, created_at DESC);
        CREATE INDEX IF NOT EXISTS commerce_orders_admin_idx
          ON commerce_orders (payment_status, review_status, created_at DESC);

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
            CHECK (status IN ('active','revoked')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS commerce_placements_active_idx
          ON commerce_placements (placement_type, starts_at DESC, ends_at);
        CREATE INDEX IF NOT EXISTS commerce_placements_token_idx
          ON commerce_placements (chain, token_address, placement_type, starts_at DESC);
        CREATE UNIQUE INDEX IF NOT EXISTS payment_invoices_one_pending_commerce_order_idx
          ON payment_invoices (commerce_order_id)
          WHERE commerce_order_id IS NOT NULL AND status='pending';
      `).catch(error => { commerceSchemaPromise = null; throw error; });
    }
    await commerceSchemaPromise;
    next();
  } catch (error) {
    res.status(500).json({ error: "Commerce database setup is unavailable" });
  }
}

export function registerModerationRoutes(app) {
  app.use(["/api/commerce", "/api/admin/commerce", "/api/promotions", "/api/tokens"], ensureCommerceSchema);

  app.post("/api/tokens/:chain/:address/submit", requireWalletSession, async (req, res) => {
    const chain = String(req.params.chain || "").toLowerCase();
    const address = String(req.params.address || "").trim();
    const tokenName = String(req.body?.token_name || "").trim().slice(0, 120);
    if (!/^[a-z0-9_-]{2,40}$/.test(chain) || !address || address.length > 128 || !tokenName) {
      return res.status(400).json({ error: "Valid token network, contract address and token name are required" });
    }
    try {
      const result = await pool.query(
        `INSERT INTO approved_tokens (chain, token_address, status, token_name, submitted_by)
         VALUES ($1,$2,'pending',$3,$4)
         ON CONFLICT (chain, token_address) DO UPDATE SET
           token_name=CASE WHEN approved_tokens.status IN ('pending','rejected') THEN EXCLUDED.token_name ELSE approved_tokens.token_name END,
           status=CASE WHEN approved_tokens.status='rejected' THEN 'pending' ELSE approved_tokens.status END,
           submitted_by=CASE WHEN approved_tokens.status IN ('pending','rejected') THEN EXCLUDED.submitted_by ELSE approved_tokens.submitted_by END,
           updated_at=NOW()
         RETURNING chain, token_address, status, token_name, created_at`,
        [chain, address, tokenName, req.walletSession.wallet_address]
      );
      res.status(202).json({ token: result.rows[0], message: "Token submitted for manual review" });
    } catch {
      res.status(500).json({ error: "Unable to submit token for review" });
    }
  });

  app.get("/api/tokens/:chain/:address/eligibility", async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT chain, token_address, status, token_name
         FROM approved_tokens
         WHERE chain=$1 AND lower(token_address)=lower($2)`,
        [String(req.params.chain).toLowerCase(), String(req.params.address)]
      );
      const token = result.rows[0] || null;
      res.json({
        approved: token?.status === "approved",
        status: token?.status || "not_submitted",
        token_name: token?.token_name || null,
        paid_services_available: token?.status === "approved"
      });
    } catch {
      res.status(500).json({ error: "Unable to check token approval" });
    }
  });

  app.get("/api/admin/tokens", requireAdmin, async (req, res) => {
    try {
      const status = String(req.query.status || "pending").toLowerCase();
      const allowed = ["pending", "approved", "rejected", "suspended", "all"];
      if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid review status" });
      const result = status === "all"
        ? await pool.query("SELECT * FROM approved_tokens ORDER BY created_at DESC LIMIT 500")
        : await pool.query("SELECT * FROM approved_tokens WHERE status=$1 ORDER BY created_at DESC LIMIT 500", [status]);
      res.json(result.rows);
    } catch {
      res.status(500).json({ error: "Unable to load token review queue" });
    }
  });

  app.post("/api/admin/tokens/:chain/:address/decision", requireAdmin, async (req, res) => {
    const chain = String(req.params.chain || "").toLowerCase();
    const address = String(req.params.address || "").trim();
    const status = String(req.body?.status || "").toLowerCase();
    const note = String(req.body?.note || "").trim().slice(0, 1000);
    const tokenName = String(req.body?.token_name || "").trim().slice(0, 120);
    if (!/^[a-z0-9_-]{2,40}$/.test(chain) || !address || address.length > 128) {
      return res.status(400).json({ error: "Invalid token network or address" });
    }
    if (!["approved", "rejected", "suspended", "pending"].includes(status)) {
      return res.status(400).json({ error: "Decision must be approved, rejected, suspended or pending" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const saved = await client.query(
        `INSERT INTO approved_tokens
         (chain, token_address, status, token_name, reviewed_by, review_note, reviewed_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,NOW(),NOW())
         ON CONFLICT (chain, token_address) DO UPDATE SET
           status=EXCLUDED.status,
           token_name=COALESCE(NULLIF(EXCLUDED.token_name,''), approved_tokens.token_name),
           reviewed_by=EXCLUDED.reviewed_by,
           review_note=EXCLUDED.review_note,
           reviewed_at=NOW(),
           updated_at=NOW()
         RETURNING chain, token_address, status, token_name, review_note, reviewed_at`,
        [chain, address, status, tokenName, req.adminActor, note]
      );
      await client.query(
        `INSERT INTO moderation_events (actor, action, target_type, target_key, note)
         VALUES ($1,$2,'token',$3,$4)`,
        [req.adminActor, status, chain + ":" + address.toLowerCase(), note]
      );
      await client.query("COMMIT");
      res.json({ token: saved.rows[0] });
    } catch {
      await client.query("ROLLBACK");
      res.status(500).json({ error: "Unable to save token moderation decision" });
    } finally {
      client.release();
    }
  });

  app.get("/api/admin/moderation/events", requireAdmin, async (req, res) => {
    try {
      const result = await pool.query("SELECT * FROM moderation_events ORDER BY created_at DESC LIMIT 200");
      res.json(result.rows);
    } catch {
      res.status(500).json({ error: "Unable to load moderation history" });
    }
  });

  registerCommerceRoutes(app);
}
