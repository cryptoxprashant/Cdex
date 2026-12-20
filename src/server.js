import express from "express";
import { pool, initializeDatabase } from "./db.js";
import { NETWORKS, startScanner } from "./scanner.js";
import { registerPaymentRoutes, requireWalletSession, requireActiveCommunityMember } from "./payments.js";
import rateLimit from "express-rate-limit";

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: "32kb" }));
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

registerPaymentRoutes(app);

const communityPostLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false
});

// Both chat reads and writes require a valid wallet session AND an active paid membership.
app.get("/api/community/messages", requireWalletSession, requireActiveCommunityMember, async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const result = await pool.query(
      `SELECT id, wallet_address, chain, body, reply_to_id, created_at
       FROM community_messages
       WHERE deleted_at IS NULL
       ORDER BY created_at DESC, id DESC
       LIMIT $1`,
      [limit]
    );
    res.json(result.rows.reverse());
  } catch (error) {
    res.status(500).json({ error: "Unable to load community messages" });
  }
});

app.post("/api/community/messages", communityPostLimiter, requireWalletSession, requireActiveCommunityMember, async (req, res) => {
  try {
    const body = String(req.body?.body || "").trim();
    const replyToId = req.body?.reply_to_id == null ? null : Number(req.body.reply_to_id);
    if (!body || body.length > 2000) {
      return res.status(400).json({ error: "Message must contain 1 to 2000 characters" });
    }
    if (replyToId !== null) {
      if (!Number.isSafeInteger(replyToId) || replyToId < 1) {
        return res.status(400).json({ error: "Invalid reply target" });
      }
      const parent = await pool.query(
        "SELECT id FROM community_messages WHERE id=$1 AND deleted_at IS NULL",
        [replyToId]
      );
      if (!parent.rows.length) return res.status(404).json({ error: "Reply target not found" });
    }
    const result = await pool.query(
      `INSERT INTO community_messages (wallet_address, chain, body, reply_to_id)
       VALUES ($1,$2,$3,$4)
       RETURNING id, wallet_address, chain, body, reply_to_id, created_at`,
      [req.walletSession.wallet_address, req.walletSession.chain, body, replyToId]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Unable to publish community message" });
  }
});

app.get("/api/networks", async (req, res) => {
  try {
    const counts = await pool.query(
      "SELECT chain, COUNT(*)::int AS pair_count FROM pairs GROUP BY chain"
    );
    const countByChain = Object.fromEntries(counts.rows.map(row => [row.chain, row.pair_count]));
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
    return res.status(429).json({ success: false, message: "Wait 30 seconds before testing again." });
  }
  if (!process.env.COINGECKO_API_KEY) {
    return res.status(500).json({ success: false, message: "COINGECKO_API_KEY is missing." });
  }
  coingeckoTestLastRun = Date.now();
  try {
    const response = await fetch(
      "https://api.coingecko.com/api/v3/onchain/networks/tron/pools?include=base_token,quote_token,dex",
      {
        headers: { "x-cg-demo-api-key": process.env.COINGECKO_API_KEY, accept: "application/json" },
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
      : await pool.query("SELECT * FROM pairs ORDER BY first_seen DESC LIMIT $1", [limit]);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/pairs/all", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM pairs ORDER BY first_seen DESC LIMIT 5000");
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
