import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { pool, initializeDatabase } from "./db.js";
import { startScanner } from "./scanner.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN
    ? process.env.ALLOWED_ORIGIN.split(",")
    : false
}));
app.use(express.json({ limit: "20kb" }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

app.get("/", (req, res) => {
  res.json({ name: "CDEX API", status: "running" });
});

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "healthy", database: "connected" });
  } catch (error) {
    res.status(503).json({ status: "degraded" });
  }
});

app.get("/api/pairs", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs WHERE liquidity_usd > $1 ORDER BY liquidity_usd DESC LIMIT 200",
      [10000]
    );
    res.json({ pairs: result.rows });
  } catch (error) {
    res.status(500).json({ error: "Could not load pairs" });
  }
});

app.get("/api/pairs/all", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs ORDER BY first_seen DESC LIMIT 500"
    );
    res.json({ pairs: result.rows });
  } catch (error) {
    res.status(500).json({ error: "Could not load all pairs" });
  }
});

app.get("/api/premium", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM premium_submissions WHERE payment_status = $1 AND review_status = $2 ORDER BY created_at DESC",
      ["paid", "approved"]
    );
    res.json({ premium: result.rows });
  } catch (error) {
    res.status(500).json({ error: "Could not load premium listings" });
  }
});

app.get("/api/status", (req, res) => {
  res.json({
    project: "CDEX",
    paymentsEnabled: false,
    databaseConfigured: Boolean(pool)
  });
});

async function startServer() {
  try {
    await initializeDatabase();
    console.log("CDEX database is ready");
    startScanner();
  } catch (error) {
    console.error("Database initialization failed:", error.message);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log("CDEX API listening on port " + PORT);
  });
}

startServer();
