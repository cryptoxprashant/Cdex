import crypto from "node:crypto";
import { pool } from "./db.js";
import { verifyChainPayment, activateMembership, paymentToleranceAtomic } from "./payments.js";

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

  app.post("/api/admin/payments/:id/review", adminOnly, async (req, res) => {
    const decision = String(req.body?.status || "").toLowerCase();
    const note = String(req.body?.note || "").trim().slice(0, 1000);
    if (!["approved", "rejected"].includes(decision)) return res.status(400).json({ error: "Review status must be approved or rejected" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const found = await client.query("SELECT * FROM payment_invoices WHERE id=$1 FOR UPDATE", [req.params.id]);
      if (!found.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Payment invoice not found" }); }
      const invoice = found.rows[0];
      if (invoice.status !== "pending" || !invoice.tx_hash) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Only pending invoices with a submitted transaction can be reviewed" });
      }
      if (decision === "rejected") {
        await client.query("UPDATE payment_invoices SET status='failed' WHERE id=$1", [invoice.id]);
        if (invoice.commerce_order_id) {
          await client.query("UPDATE commerce_orders SET payment_status='cancelled', review_status='rejected', review_note=$2, reviewed_by='configured-admin', reviewed_at=NOW(), updated_at=NOW() WHERE id=$1 AND payment_status='unpaid'", [invoice.commerce_order_id, note || "Payment rejected by admin"]);
        }
        await client.query("INSERT INTO moderation_events (actor, action, target_type, target_key, note) VALUES ('configured-admin','rejected','payment_invoice',$1,$2)", [invoice.id, note]);
        await client.query("COMMIT");
        return res.json({ id: invoice.id, status: "rejected" });
      }
      if (new Date(invoice.expires_at) <= new Date()) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Invoice expired before approval" });
      }
      const event = await verifyChainPayment(invoice.chain, invoice.tx_hash, invoice, paymentToleranceAtomic(invoice.chain));
      await client.query(
        "INSERT INTO payment_events (chain, tx_hash, event_index, invoice_id, wallet_address, amount_atomic) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
        [invoice.chain, invoice.tx_hash, event.eventIndex, invoice.id, invoice.wallet_address, event.amountAtomic]
      );
      const recorded = await client.query(
        "SELECT invoice_id, wallet_address, amount_atomic FROM payment_events WHERE chain=$1 AND tx_hash=$2 AND event_index=$3 FOR UPDATE",
        [invoice.chain, invoice.tx_hash, event.eventIndex]
      );
      const prior = recorded.rows[0];
      if (!prior || prior.invoice_id !== invoice.id || prior.wallet_address !== invoice.wallet_address || String(prior.amount_atomic) !== String(event.amountAtomic)) {
        throw new Error("This blockchain transfer is already assigned to another invoice");
      }
      if (invoice.purpose === "community_membership") {
        const expiresAt = await activateMembership(client, invoice);
        await client.query(
          "UPDATE community_memberships SET review_status='approved', review_note=$2, reviewed_by='configured-admin', reviewed_at=NOW() WHERE lower(wallet_address)=lower($1) AND chain=$3 AND token_chain=$4 AND lower(token_address)=lower($5)",
          [invoice.wallet_address, note, invoice.chain,
            process.env.CDEX_COMMUNITY_UNIVERSAL_MEMBERSHIP === "true" ? "*" : invoice.token_chain,
            process.env.CDEX_COMMUNITY_UNIVERSAL_MEMBERSHIP === "true" ? "*" : invoice.token_address]
        );
        await client.query("UPDATE payment_invoices SET status='paid', paid_at=NOW(), membership_expires_at=$2 WHERE id=$1", [invoice.id, expiresAt]);
      } else if (invoice.purpose === "commerce_order" && invoice.commerce_order_id) {
        await client.query("UPDATE payment_invoices SET status='paid', paid_at=NOW() WHERE id=$1", [invoice.id]);
        await client.query("UPDATE commerce_orders SET payment_status='paid', paid_at=NOW(), updated_at=NOW() WHERE id=$1 AND payment_status='unpaid'", [invoice.commerce_order_id]);
      } else {
        throw new Error("Unsupported payment invoice purpose");
      }
      await client.query("INSERT INTO moderation_events (actor, action, target_type, target_key, note) VALUES ('configured-admin','approved','payment_invoice',$1,$2)", [invoice.id, note]);
      await client.query("COMMIT");
      return res.json({
        id: invoice.id, status: "approved", purpose: invoice.purpose,
        message: invoice.purpose === "commerce_order"
          ? "Payment approved. Separate order review is still required before activation."
          : "Payment approved and Community membership activated."
      });
    } catch (error) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: error.message || "Unable to review payment" });
    } finally { client.release(); }
  });

}
