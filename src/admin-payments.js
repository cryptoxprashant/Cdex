import crypto from "node:crypto";
import { pool } from "./db.js";

function adminOnly(req, res, next) {
  const expected = process.env.CDEX_ADMIN_TOKEN;
  if (!expected) return res.status(503).json({ error: "Admin access is not configured" });
  const supplied = String(req.headers.authorization || "");
  const a = Buffer.from(supplied), b = Buffer.from("Bearer " + expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Admin authentication required" });
  }
  next();
}

export function registerAdminPaymentRoutes(app) {
  app.get("/api/admin/payments/summary", adminOnly, async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status='pending' AND expires_at > NOW())::int AS pending_count,
          COUNT(*) FILTER (WHERE status='paid')::int AS paid_count,
          COUNT(*) FILTER (WHERE status='expired' OR (status='pending' AND expires_at <= NOW()))::int AS expired_count,
          COALESCE(SUM(amount_display) FILTER (WHERE status='paid'),0)::text AS total_received_usdt,
          COUNT(*) FILTER (WHERE status='failed')::int AS failed_count
        FROM payment_invoices
      `);
      res.json(result.rows[0]);
    } catch {
      res.status(500).json({ error: "Unable to load payment summary" });
    }
  });

  app.get("/api/admin/payments", adminOnly, async (req, res) => {
    const status = String(req.query.status || "all").toLowerCase();
    const chain = String(req.query.chain || "all").toLowerCase();
    const search = String(req.query.search || "").trim().slice(0, 120);
    const allowed = ["all", "pending", "paid", "expired", "failed"];
    if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid payment status filter" });
    if (chain !== "all" && !["ethereum", "bsc", "polygon", "solana", "tron"].includes(chain)) {
      return res.status(400).json({ error: "Invalid network filter" });
    }
    try {
      const values = [];
      const where = [];
      if (status !== "all") {
        if (status === "expired") where.push("(i.status='expired' OR (i.status='pending' AND i.expires_at <= NOW()))");
        else { values.push(status); where.push("i.status=$" + values.length); }
      }
      if (chain !== "all") { values.push(chain); where.push("i.chain=$" + values.length); }
      if (search) {
        values.push("%" + search.replace(/[\\%_]/g, "\\$&") + "%");
        const n = values.length;
        where.push("(i.id::text ILIKE $" + n + " OR i.wallet_address ILIKE $" + n + " OR COALESCE(i.tx_hash,'') ILIKE $" + n + ")");
      }
      const result = await pool.query(
        `SELECT i.id, i.purpose, i.wallet_address, i.chain, i.token_symbol,
                i.amount_display::text AS amount_display, i.status, i.tx_hash,
                i.created_at, i.paid_at, i.expires_at, i.receiver_address,
                e.event_index
         FROM payment_invoices i
         LEFT JOIN payment_events e ON e.invoice_id=i.id
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY i.created_at DESC LIMIT 300`,
        values
      );
      res.json(result.rows);
    } catch {
      res.status(500).json({ error: "Unable to load payment records" });
    }
  });
}
