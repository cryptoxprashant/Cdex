import express from "express";
import { pool, initializeDatabase } from "./db.js";
import { NETWORKS, startScanner } from "./scanner.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json());
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/", (req, res) => {
  res.json({ name: "CDEX API", status: "running" });
});

// One canonical network list for all CDEX pages.
app.get("/api/networks", async (req, res) => {
  try {
    const counts = await pool.query(
      "SELECT chain, COUNT(*)::int AS pair_count FROM pairs GROUP BY chain"
    );
    const countByChain = Object.fromEntries(
      counts.rows.map(row => [row.chain, row.pair_count])
    );

    res.json(NETWORKS.map(network => ({
      id: network.id,
      name: network.name,
      pair_count: countByChain[network.id] || 0
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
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
      "https://api.coingecko.com/api/v3/onchain/networks/tron/pools?include=base_token,quote_token,dex",
      {
        headers: {
          "x-cg-demo-api-key": process.env.COINGECKO_API_KEY,
          accept: "application/json"
        },
        signal: AbortSignal.timeout(20000)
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
      network: "Tron",
      pools_returned: pools.length,
      sample_pool: pools[0]?.attributes?.name || null,
      message: "CDEX successfully connected!"
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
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

// Optional network filter: /api/pairs?network=solana
app.get("/api/pairs", async (req, res) => {
  try {
    const network = String(req.query.network || req.query.chain || "").toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 5000, 1), 5000);

    if (network && !NETWORKS.some(item => item.id === network)) {
      return res.status(400).json({
        error: "Unsupported network",
        supported_networks: NETWORKS.map(item => item.id)
      });
    }

    const result = network
      ? await pool.query(
          "SELECT * FROM pairs WHERE chain = $1 ORDER BY first_seen DESC LIMIT $2",
          [network, limit]
        )
      : await pool.query(
          "SELECT * FROM pairs ORDER BY first_seen DESC LIMIT $1",
          [limit]
        );

    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// Coin Details lookup: accepts a pool address or either token address.
// A pairAddress query parameter takes precedence when supplied.
app.get("/api/pairs/:chain/:address", async (req, res) => {
  try {
    const chain = String(req.params.chain || "").toLowerCase();
    const address = String(req.query.pairAddress || req.params.address || "").trim();
    if (!NETWORKS.some(item => item.id === chain)) {
      return res.status(400).json({ error: "Unsupported network" });
    }
    if (!address || address.length > 200) {
      return res.status(400).json({ error: "A valid pair or token address is required" });
    }
    const result = await pool.query(
      `SELECT * FROM pairs
       WHERE chain = $1 AND (
         LOWER(pair_address) = LOWER($2)
         OR LOWER(token0_address) = LOWER($2)
         OR LOWER(token1_address) = LOWER($2)
       )
       ORDER BY CASE WHEN LOWER(pair_address) = LOWER($2) THEN 0 ELSE 1 END,
                liquidity_usd DESC NULLS LAST
       LIMIT 1`,
      [chain, address]
    );
    if (!result.rows.length) return res.status(404).json({ error: "Pair not found" });
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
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
    console.log("CDEX ten-network market scanner started");
  } catch (error) {
    console.error("Startup error:", error.message);
  }
});
