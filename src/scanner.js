
import { ethers } from "ethers";
import { pool } from "./db.js";

const CHAINS = [
  {
    name: "ethereum",
    rpc: process.env.ETH_RPC_URL,
    factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f"
  },
  {
    name: "bsc",
    rpc: process.env.BSC_RPC_URL,
    factory: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73"
  }
];

const eventInterface = new ethers.Interface([
  "event PairCreated(address indexed token0, address indexed token1, address pair, uint256)"
]);

const eventTopic = ethers.id(
  "PairCreated(address,address,address,uint256)"
);

async function readTokenSymbol(provider, address) {
  try {
    const contract = new ethers.Contract(
      address,
      ["function symbol() view returns (string)"],
      provider
    );

    const symbol = await contract.symbol();
    if (typeof symbol === "string" && symbol.trim()) {
      return symbol.trim();
    }
  } catch (error) {
    // Try bytes32 format below.
  }

  try {
    const iface = new ethers.Interface([
      "function symbol() view returns (bytes32)"
    ]);

    const result = await provider.call({
      to: address,
      data: iface.encodeFunctionData("symbol")
    });

    return ethers.decodeBytes32String(
      iface.decodeFunctionResult("symbol", result)[0]
    ).trim() || null;
  } catch (error) {
    return null;
  }
}

async function savePair(chain, provider, log) {
  const parsed = eventInterface.parseLog(log);

  const token0 = parsed.args.token0.toLowerCase();
  const token1 = parsed.args.token1.toLowerCase();
  const pairAddress = parsed.args.pair.toLowerCase();

  const [symbol0, symbol1] = await Promise.all([
    readTokenSymbol(provider, token0),
    readTokenSymbol(provider, token1)
  ]);

  await pool.query(
    `INSERT INTO pairs
      (chain, pair_address, token0_address, token1_address,
       token0_symbol, token1_symbol, liquidity_status)
     VALUES ($1, $2, $3, $4, $5, $6, 'unknown')
     ON CONFLICT (chain, pair_address) DO UPDATE SET
       token0_symbol = COALESCE(pairs.token0_symbol, EXCLUDED.token0_symbol),
       token1_symbol = COALESCE(pairs.token1_symbol, EXCLUDED.token1_symbol)`,
    [chain, pairAddress, token0, token1, symbol0, symbol1]
  );
}

async function updatePairMarketData(chain, pair, row) {
  const token0 = row.token0_address?.toLowerCase();
  const token1 = row.token1_address?.toLowerCase();

  const baseAddress = pair.baseToken?.address?.toLowerCase();
  const quoteAddress = pair.quoteToken?.address?.toLowerCase();

  let symbol0 = null;
  let symbol1 = null;
  let priceUsd = null;

  const basePrice = Number(pair.priceUsd);
  const nativePrice = Number(pair.priceNative);

  if (baseAddress === token0) {
    symbol0 = pair.baseToken?.symbol || null;
    priceUsd = Number.isFinite(basePrice) && basePrice > 0
      ? basePrice : null;
  } else if (baseAddress === token1) {
    symbol1 = pair.baseToken?.symbol || null;
  }

  if (quoteAddress === token0) {
    symbol0 = pair.quoteToken?.symbol || null;
    if (basePrice > 0 && nativePrice > 0) {
      priceUsd = basePrice / nativePrice;
    }
  } else if (quoteAddress === token1) {
    symbol1 = pair.quoteToken?.symbol || null;
  }

  const liquidity = pair.liquidity?.usd ?? null;
  const volume = pair.volume?.h24 ?? null;
  const change = pair.priceChange?.h24 ?? null;
  const buys = pair.txns?.h24?.buys ?? null;
  const sells = pair.txns?.h24?.sells ?? null;
  const fdv = pair.fdv ?? null;
  const marketCap = pair.marketCap ?? null;

  const createdAt = pair.pairCreatedAt
    ? new Date(Number(pair.pairCreatedAt))
    : null;

  await pool.query(
    `UPDATE pairs SET
      token0_symbol = COALESCE($1, token0_symbol),
      token1_symbol = COALESCE($2, token1_symbol),
      liquidity_usd = COALESCE($3, liquidity_usd),
      liquidity_status = CASE
        WHEN $3::numeric IS NOT NULL THEN 'available'
        ELSE liquidity_status
      END,
      price_usd = COALESCE($4, price_usd),
      volume_24h_usd = COALESCE($5, volume_24h_usd),
      price_change_24h = COALESCE($6, price_change_24h),
      buys_24h = COALESCE($7, buys_24h),
      sells_24h = COALESCE($8, sells_24h),
      fdv_usd = COALESCE($9, fdv_usd),
      market_cap_usd = COALESCE($10, market_cap_usd),
      pair_created_at = COALESCE($11, pair_created_at),
      dex_id = COALESCE($12, dex_id),
      pair_url = COALESCE($13, pair_url),
      last_updated = NOW()
     WHERE chain = $14 AND pair_address = $15`,
    [
      symbol0,
      symbol1,
      liquidity,
      priceUsd,
      volume,
      change,
      buys,
      sells,
      fdv,
      marketCap,
      createdAt && !isNaN(createdAt.getTime()) ? createdAt : null,
      pair.dexId || null,
      pair.url || null,
      chain,
      row.pair_address
    ]
  );
}




async function refreshMarketData() {
  await pool.query(`
    ALTER TABLE pairs
    ADD COLUMN IF NOT EXISTS market_checked_at TIMESTAMPTZ
  `);

  const result = await pool.query(`
    SELECT chain, pair_address, token0_address, token1_address
    FROM (
      SELECT *,
        ROW_NUMBER() OVER (
          PARTITION BY chain
          ORDER BY market_checked_at ASC NULLS FIRST, first_seen ASC
        ) AS rn
      FROM pairs
    ) p
    WHERE rn <= 30
  `);

  const rowsByChain = {};

  for (const row of result.rows) {
    if (!rowsByChain[row.chain]) {
      rowsByChain[row.chain] = [];
    }
    rowsByChain[row.chain].push(row);
  }

  console.log("Market refresh selected:", result.rows.length, "pairs");

  for (const [chain, rows] of Object.entries(rowsByChain)) {
    console.log("Refreshing", chain, rows.length, "pairs");
  
console.log(
  "Selected BSC addresses:",
  chain === "bsc" ? rows.map(r => r.pair_address) : "not BSC"
);
    const addresses = rows.map(r => r.pair_address).join(",");

    try {
      await new Promise(resolve => setTimeout(resolve, 5000));

      const response = await fetch(
        `https://api.dexscreener.com/latest/dex/pairs/${chain}/${addresses}`
      );

      if (!response.ok) {
        console.error("Market API error:", chain, response.status);

        await pool.query(
          `UPDATE pairs
           SET market_checked_at = NOW()
           WHERE chain = $1 AND pair_address = ANY($2::text[])`,
          [chain, rows.map(r => r.pair_address)]
        );

        console.log("Marked failed batch as checked:", chain, rows.length);
        continue;
      }

      const data = await response.json();
      const returnedPairs = data.pairs || [];

      await pool.query(
        `UPDATE pairs
         SET market_checked_at = NOW()
         WHERE chain = $1 AND pair_address = ANY($2::text[])`,
        [chain, rows.map(r => r.pair_address)]
      );

      let matched = 0;

      for (const pair of returnedPairs) {
        const row = rows.find(
          r => r.pair_address.toLowerCase() ===
            pair.pairAddress?.toLowerCase()
        );

        if (row) {
          await updatePairMarketData(chain, pair, row);
          matched++;
        }
      }

      console.log(
        "Market refresh result:",
        chain,
        "selected:", rows.length,
        "returned:", returnedPairs.length,
        "matched:", matched
      );

    } catch (error) {
      console.error("Market refresh failed:", chain, error.message);

      try {
        await pool.query(
          `UPDATE pairs
           SET market_checked_at = NOW()
           WHERE chain = $1 AND pair_address = ANY($2::text[])`,
          [chain, rows.map(r => r.pair_address)]
        );

        console.log("Marked failed batch as checked:", chain);
      } catch (dbError) {
        console.error("Could not update check timestamps:", dbError.message);
      }
    }
  }

  console.log("CDEX market data refresh completed");
}



async function scanChain(config) {
  if (!config.rpc) {
    console.log(config.name + " RPC URL missing");
    return;
  }

  const provider = new ethers.JsonRpcProvider(config.rpc);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS scanner_cursors (
      chain TEXT PRIMARY KEY,
      last_block BIGINT NOT NULL
    )
  `);

  const latest = await provider.getBlockNumber();

  const saved = await pool.query(
    "SELECT last_block FROM scanner_cursors WHERE chain = $1",
    [config.name]
  );

  let lastBlock;

  if (saved.rows.length) {
    lastBlock = Number(saved.rows[0].last_block);
  } else {
    lastBlock = Math.max(0, latest - 100);

    await pool.query(
      "INSERT INTO scanner_cursors (chain, last_block) VALUES ($1, $2)",
      [config.name, lastBlock]
    );
  }

  if (latest <= lastBlock) return;

  const endBlock = Math.min(latest, lastBlock + 1000);

  const logs = await provider.getLogs({
    address: config.factory,
    fromBlock: lastBlock + 1,
    toBlock: endBlock,
    topics: [eventTopic]
  });

  for (const log of logs) {
    await savePair(config.name, provider, log);
  }

  await pool.query(
    "UPDATE scanner_cursors SET last_block = $1 WHERE chain = $2",
    [endBlock, config.name]
  );

  console.log(
    `${config.name}: scanned through block ${endBlock}; found ${logs.length} pairs`
  );
}

let scanning = false;
let lastMarketRefresh = 0;

export function startScanner() {
  async function run() {
    if (scanning) return;

    scanning = true;

    try {
      for (const chain of CHAINS) {
        try {
          await scanChain(chain);
        } catch (error) {
          console.error(chain.name + " scanner error:", error.message);
        }
      }

      if (Date.now() - lastMarketRefresh >= 600000) {
        await refreshMarketData();
        lastMarketRefresh = Date.now();
      }
    } finally {
      scanning = false;
    }
  }

  run();
  setInterval(run, 15000);
}
