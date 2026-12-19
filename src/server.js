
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

const NETWORK_MAP = {
  ethereum: "eth",
  bsc: "bsc"
};

const cache = new Map();

function getCached(key) {
  const item = cache.get(key);

  if (!item || Date.now() > item.expiresAt) {
    cache.delete(key);
    return null;
  }

  return item.data;
}

function setCached(key, data, seconds = 30) {
  cache.set(key, {
    data,
    expiresAt: Date.now() + seconds * 1000
  });
}

async function geckoRequest(path, query = "") {
  if (!process.env.COINGECKO_API_KEY) {
    throw new Error("COINGECKO_API_KEY is missing.");
  }

  const url =
    "https://api.coingecko.com/api/v3/onchain/" +
    path +
    query;

  const response = await fetch(url, {
    headers: {
      "x-cg-demo-api-key": process.env.COINGECKO_API_KEY,
      "accept": "application/json"
    }
  });

  const body = await response.json();

  if (!response.ok) {
    const error = new Error(
      body.error ||
      body.status?.error_message ||
      "GeckoTerminal API request failed."
    );

    error.status = response.status;
    throw error;
  }

  return body;
}

function validatePairRequest(chain, address) {
  if (!NETWORK_MAP[chain]) {
    return "Unsupported blockchain. Currently supported: ethereum and bsc.";
  }

  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return "Invalid pair contract address.";
  }

  return null;
}

// Weekly and monthly candles are aggregated from daily candles.
function aggregateCandles(candles, timeframe) {
  const groups = new Map();

  for (const candle of candles) {
    const timestamp = Number(candle[0]);
    const date = new Date(timestamp * 1000);

    let bucket;

    if (timeframe === "1w") {
      const day = date.getUTCDay();
      const daysSinceMonday = (day + 6) % 7;

      date.setUTCDate(date.getUTCDate() - daysSinceMonday);
      date.setUTCHours(0, 0, 0, 0);

      bucket = Math.floor(date.getTime() / 1000);
    } else {
      date.setUTCDate(1);
      date.setUTCHours(0, 0, 0, 0);

      bucket = Math.floor(date.getTime() / 1000);
    }

    if (!groups.has(bucket)) {
      groups.set(bucket, {
        time: bucket,
        open: Number(candle[1]),
        high: Number(candle[2]),
        low: Number(candle[3]),
        close: Number(candle[4]),
        volume: Number(candle[5]) || 0
      });
    } else {
      const group = groups.get(bucket);

      group.high = Math.max(group.high, Number(candle[2]));
      group.low = Math.min(group.low, Number(candle[3]));
      group.close = Number(candle[4]);
      group.volume += Number(candle[5]) || 0;
    }
  }

  return Array.from(groups.values())
    .sort((a, b) => a.time - b.time)
    .map(c => [
      c.time,
      c.open,
      c.high,
      c.low,
      c.close,
      c.volume
    ]);
}

// API home.
app.get("/", (req, res) => {
  res.json({
    name: "CDEX API",
    status: "running"
  });
});

// Test CoinGecko connection.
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
    const body = await geckoRequest(
      "networks/tron/pools",
      "?include=base_token,quote_token,dex"
    );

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
    res.status(error.status || 500).json({
      success: false,
      message: error.message
    });
  }
});

// Database health check.
app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "healthy",
      database: "connected"
    });

  } catch (error) {
    res.status(500).json({
      status: "unhealthy",
      error: error.message
    });
  }
});

// All discovered trading pairs.
app.get("/api/pairs/all", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs ORDER BY first_seen DESC LIMIT 5000"
    );

    res.json(result.rows);

  } catch (error) {
    res.status(500).json({
      error: error.message
    });
  }
});

// Individual trading pair details.
app.get("/api/pairs/:chain/:address", async (req, res) => {
  const { chain, address } = req.params;

  const validationError = validatePairRequest(chain, address);

  if (validationError) {
    return res.status(400).json({
      success: false,
      message: validationError
    });
  }

  try {
    const result = await pool.query(
      `SELECT *
       FROM pairs
       WHERE chain = $1 AND LOWER(pair_address) = LOWER($2)
       LIMIT 1`,
      [chain, address]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: "Trading pair not found."
      });
    }

    res.json({
      success: true,
      pair: result.rows[0]
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// Recent executed BUY and SELL transactions.
app.get("/api/pairs/:chain/:address/trades", async (req, res) => {
  const { chain, address } = req.params;

  const validationError = validatePairRequest(chain, address);

  if (validationError) {
    return res.status(400).json({
      success: false,
      message: validationError
    });
  }

  const cacheKey = `trades:${chain}:${address.toLowerCase()}`;
  const cached = getCached(cacheKey);

  if (cached) {
    return res.json(cached);
  }

  try {
    const network = NETWORK_MAP[chain];

    const body = await geckoRequest(
      `networks/${network}/pools/${address}/trades`
    );

    const trades = (body.data || []).map(item => {
      const trade = item.attributes || {};

      return {
        time: trade.block_timestamp || null,
        type: String(trade.kind || "").toUpperCase(),
        value_usd: Number(trade.volume_in_usd) || null,
        from_token_address: trade.from_token_address || null,
        to_token_address: trade.to_token_address || null,
        from_token_amount: Number(trade.from_token_amount) || null,
        to_token_amount: Number(trade.to_token_amount) || null,
        from_token_price_usd: Number(trade.price_from_in_usd) || null,
        to_token_price_usd: Number(trade.price_to_in_usd) || null,
        trader: trade.tx_from_address || null,
        transaction_hash: trade.tx_hash || null,
        block_number: trade.block_number || null,
        pool_address: trade.pool_address || address
      };
    });

    const result = {
      success: true,
      network,
      pair_address: address,
      source: "GeckoTerminal",
      data_type: "executed_transactions",
      trades
    };

    setCached(cacheKey, result, 30);

    res.json(result);

  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message
    });
  }
});

// Chart data for supported timeframes.
app.get("/api/pairs/:chain/:address/ohlcv/:timeframe", async (req, res) => {
  const { chain, address, timeframe } = req.params;

  const validationError = validatePairRequest(chain, address);

  if (validationError) {
    return res.status(400).json({
      success: false,
      message: validationError
    });
  }

  const supportedTimeframes = [
    "1m", "5m", "15m",
    "1h", "4h", "1d", "1w", "1M"
  ];

  if (!supportedTimeframes.includes(timeframe)) {
    return res.status(400).json({
      success: false,
      message: "Unsupported timeframe."
    });
  }

  const cacheKey =
    `ohlcv:${chain}:${address.toLowerCase()}:${timeframe}`;

  const cached = getCached(cacheKey);

  if (cached) {
    return res.json(cached);
  }

  try {
    const network = NETWORK_MAP[chain];

    let apiTimeframe;
    let aggregate;
    let limit = 300;

    if (timeframe === "1m") {
      apiTimeframe = "minute";
      aggregate = 1;
    } else if (timeframe === "5m") {
      apiTimeframe = "minute";
      aggregate = 5;
    } else if (timeframe === "15m") {
      apiTimeframe = "minute";
      aggregate = 15;
    } else if (timeframe === "1h") {
      apiTimeframe = "hour";
      aggregate = 1;
    } else if (timeframe === "4h") {
      apiTimeframe = "hour";
      aggregate = 4;
    } else {
      apiTimeframe = "day";
      aggregate = 1;
      limit = 1000;
    }

    const body = await geckoRequest(
      `networks/${network}/pools/${address}/ohlcv/${apiTimeframe}`,
      `?aggregate=${aggregate}&limit=${limit}&currency=usd`
    );

    let candles =
      body.data?.attributes?.ohlcv_list || [];

    if (timeframe === "1w" || timeframe === "1M") {
      candles = aggregateCandles(candles, timeframe);
    }

    const result = {
      success: true,
      network,
      pair_address: address,
      timeframe,
      source: "GeckoTerminal",
      candles
    };

    setCached(cacheKey, result, 60);

    res.json(result);

  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message
    });
  }
});

// Start backend and scanner.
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
