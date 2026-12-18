
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { pool, initializeDatabase } from "./db.js";
import { startScanner } from "./scanner.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 100
}));

app.get("/", (req, res) => {
  res.json({ name: "CDEX API", status: "running" });
});

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "healthy", database: "connected" });
  } catch (error) {
    res.status(500).json({
      status: "unhealthy",
      error: error.message
    });
  }
});

app.get("/api/pairs", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs WHERE liquidity_usd > 10000 ORDER BY liquidity_usd DESC LIMIT 500"
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/pairs/all", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs ORDER BY first_seen DESC LIMIT 500"
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/premium", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM premium_submissions WHERE payment_status = 'paid' AND review_status = 'approved' ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, async () => {
  console.log("CDEX API listening on port " + PORT);

  try {
    await initializeDatabase();
    console.log("CDEX database is ready");
    startScanner();
  } catch (error) {
    console.error("Startup error:", error.message);
  }
});
