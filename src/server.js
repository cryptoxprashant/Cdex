import express from "express";
import { pool, initializeDatabase } from "./db.js";
import { startScanner } from "./scanner.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json());
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});
app.get("/", (req, res) => {
  res.json({ name: "CDEX API", status: "running" });
});

let coingeckoTestLastRun = 0;

app.get("/api/test/coingecko", async (req, res) => {
  if (Date.now() - coingeckoTestLastRun < 30000) {
    return res.status(429).json({
      success: false,
      message: "Wait 30 seconds before testing again."
    });
  }

  if (!process.env.COINGECKO_API_KEY) {
    return res.status(500).json({
      success: false,
      message: "COINGECKO_API_KEY is missing."
    });
  }

  coingeckoTestLastRun = Date.now();

  try {
    const response = await fetch(
      "https://api.coingecko.com/api/v3/onchain/networks/polygon_pos/pools?include=base_token,quote_token,dex",
      {
        headers: {
          "x-cg-demo-api-key": process.env.COINGECKO_API_KEY,
          "accept": "application/json"
        }
      }
    );

    const body = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        provider_status: response.status,
        message: body.error || body.status?.error_message || "API request failed."
      });
    }

    const pools = body.data || [];

    res.json({
      success: true,
      provider: "GeckoTerminal On-chain API",
      network: "Polygon",
      pools_returned: pools.length,
      sample_pool: pools[0]?.attributes?.name || null,
      message: "CDEX successfully connected!"
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "healthy", database: "connected" });
  } catch (error) {
    res.status(500).json({ status: "unhealthy", error: error.message });
  }
});

app.get("/api/pairs/all", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs ORDER BY first_seen DESC LIMIT 5000"
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, "0.0.0.0", async () => {
  console.log("CDEX API listening on port " + PORT);

  try {
    await initializeDatabase();
    console.log("CDEX database is ready");

    startScanner();
    console.log("CDEX blockchain scanner started");
  } catch (error) {
    console.error("Startup error:", error.message);
  }
});
