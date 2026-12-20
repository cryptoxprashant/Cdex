import crypto from "node:crypto";
import { pool } from "./db.js";
import { requireWalletSession } from "./payments.js";

function requireAdmin(req, res, next) {
  const expected = process.env.CDEX_ADMIN_TOKEN;
  if (!expected) return res.status(503).json({ error: "Admin access is not configured" });
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Admin authentication required" });
  }
  req.adminActor = "configured-admin";
  next();
}

export function registerModerationRoutes(app) {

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
      const result = await pool.query(
        "SELECT * FROM moderation_events ORDER BY created_at DESC LIMIT 200"
      );
      res.json(result.rows);
    } catch {
      res.status(500).json({ error: "Unable to load moderation history" });
    }
  });
}
