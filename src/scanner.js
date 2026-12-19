
import { ethers } from "ethers";
import { pool } from "./db.js";

// Currently enabled blockchain pair scanners.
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

const NETWORK_MAP = {
  ethereum: "eth",
  bsc: "bsc"
};

const eventInterface = new ethers.Interface([
  "event PairCreated(address indexed token0, address indexed token1, address pair, uint256)"
]);

const eventTopic = ethers.id(
  "PairCreated(address,address,address,uint256)"
);

// Read a token's symbol from its contract.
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

// Save a newly discovered trading pair.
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
      (
        chain,
        pair_address,
        token0_address,
        token1_address,
        token0_symbol,
        token1_symbol,
        liquidity_status
      )
     VALUES ($1, $2, $3, $4, $5, $6, 'unknown')
     ON CONFLICT (chain, pair_address) DO UPDATE SET
       token0_symbol = COALESCE(
         pairs.token0_symbol,
         EXCLUDED.token0_symbol
       ),
       token1_symbol = COALESCE(
         pairs.token1_symbol,
         EXCLUDED.token1_symbol
       )`,
    [
      chain,
      pairAddress,
      token0,
      token1,
      symbol0,
      symbol1
    ]
  );
}

// Update a pair using GeckoTerminal market data.
async function updatePairMarketData(
  chain,
  poolData,
  row,
  included = []
) {
  const attributes = poolData.attributes || {};
  const relationships = poolData.relationships || {};

  const baseId = relationships.base_token?.data?.id;
  const quoteId = relationships.quote_token?.data?.id;
  const dexId = relationships.dex?.data?.id;

  const baseToken = included.find(item => item.id === baseId);
  const quoteToken = included.find(item => item.id === quoteId);
  const dex = included.find(item => item.id === dexId);

  const baseAddress =
    baseToken?.attributes?.address?.toLowerCase();

  const quoteAddress =
    quoteToken?.attributes?.address?.toLowerCase();

  const token0 = row.token0_address?.toLowerCase();
  const token1 = row.token1_address?.toLowerCase();

  let symbol0 = null;
  let symbol1 = null;
  let priceUsd = null;

  // Store the USD price of token0.
  if (baseAddress === token0) {
    symbol0 = baseToken?.attributes?.symbol || null;
    priceUsd = Number(attributes.base_token_price_usd) || null;
  } else if (baseAddress === token1) {
    symbol1 = baseToken?.attributes?.symbol || null;
  }

  if (quoteAddress === token0) {
    symbol0 = quoteToken?.attributes?.symbol || null;
    priceUsd = Number(attributes.quote_token_price_usd) || null;
  } else if (quoteAddress === token1) {
    symbol1 = quoteToken?.attributes?.symbol || null;
  }

  const liquidity =
    Number(attributes.reserve_in_usd) || null;

  const volume =
    Number(attributes.volume_usd?.h24) || null;

  const changes =
    attributes.price_change_percentage || {};

  const transactions =
    attributes.transactions || {};

  const createdAt = attributes.pool_created_at
    ? new Date(attributes.pool_created_at)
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
      price_change_5m = COALESCE($6, price_change_5m),
      price_change_1h = COALESCE($7, price_change_1h),
      price_change_6h = COALESCE($8, price_change_6h),
      price_change_24h = COALESCE($9, price_change_24h),
      buys_24h = COALESCE($10, buys_24h),
      sells_24h = COALESCE($11, sells_24h),
      fdv_usd = COALESCE($12, fdv_usd),
      market_cap_usd = COALESCE($13, market_cap_usd),
      pair_created_at = COALESCE($14, pair_created_at),
      dex_id = COALESCE($15, dex_id),
      last_updated = NOW()
     WHERE chain = $16 AND pair_address = $17`,
    [
      symbol0,
      symbol1,
      liquidity,
      priceUsd,
      volume,
      changes.m5 ?? null,
      changes.h1 ?? null,
      changes.h6 ?? null,
      changes.h24 ?? null,
      transactions.h24?.buys ?? null,
      transactions.h24?.sells ?? null,
      attributes.fdv_usd ?? null,
      attributes.market_cap_usd ?? null,
      createdAt && !isNaN(createdAt.getTime())
        ? createdAt
        : null,
      dex?.attributes?.name || dexId || null,
      chain,
      row.pair_address
    ]
  );
}

// Refresh market information from GeckoTerminal.
async function refreshMarketData() {
  await pool.query(`
    ALTER TABLE pairs
    ADD COLUMN IF NOT EXISTS market_checked_at TIMESTAMPTZ
  `);

  await pool.query(`
    ALTER TABLE pairs
    ADD COLUMN IF NOT EXISTS price_change_5m NUMERIC,
    ADD COLUMN IF NOT EXISTS price_change_1h NUMERIC,
    ADD COLUMN IF NOT EXISTS price_change_6h NUMERIC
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

  console.log(
    "Market refresh selected:",
    result.rows.length,
    "pairs"
  );

  for (const [chain, rows] of Object.entries(rowsByChain)) {
    console.log("Refreshing", chain, rows.length, "pairs");

    const network = NETWORK_MAP[chain];

    if (!network) {
      console.log("Unsupported market-data network:", chain);
      continue;
    }

    const addresses = rows
      .map(row => row.pair_address)
      .join(",");

    try {
      await new Promise(resolve => setTimeout(resolve, 5000));

      const response = await fetch(
        `https://api.coingecko.com/api/v3/onchain/networks/${network}/pools/multi/${addresses}?include=base_token,quote_token,dex`,
        {
          headers: {
            "x-cg-demo-api-key": process.env.COINGECKO_API_KEY,
            "accept": "application/json"
          }
        }
      );

      if (!response.ok) {
        const errorText = await response.text();

        console.error(
          "GeckoTerminal market API error:",
          chain,
          response.status,
          errorText
        );

        continue;
      }

      const data = await response.json();

      const returnedPools = data.data || [];
      const included = data.included || [];

      let matched = 0;

      for (const poolData of returnedPools) {
        const poolAddress =
          poolData.attributes?.address?.toLowerCase();

        const row = rows.find(
          item =>
            item.pair_address.toLowerCase() === poolAddress
        );

        if (row) {
          await updatePairMarketData(
            chain,
            poolData,
            row,
            included
          );

          matched++;
        }
      }

      // Mark this batch checked only after a successful API response.
      await pool.query(
        `UPDATE pairs
         SET market_checked_at = NOW()
         WHERE chain = $1
         AND pair_address = ANY($2::text[])`,
        [
          chain,
          rows.map(row => row.pair_address)
        ]
      );

      console.log(
        "GeckoTerminal refresh result:",
        chain,
        "selected:", rows.length,
        "returned:", returnedPools.length,
        "matched:", matched
      );

    } catch (error) {
      console.error(
        "Market refresh error:",
        chain,
        error.message
      );
    }
  }
}

// Scan a blockchain for newly created pairs.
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
      `INSERT INTO scanner_cursors (chain, last_block)
       VALUES ($1, $2)`,
      [config.name, lastBlock]
    );
  }

  if (latest <= lastBlock) {
    return;
  }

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
    `UPDATE scanner_cursors
     SET last_block = $1
     WHERE chain = $2`,
    [endBlock, config.name]
  );

  console.log(
    `${config.name}: scanned through block ${endBlock}; found ${logs.length} pairs`
  );
}

let scanning = false;
let lastMarketRefresh = 0;

// Start the CDEX scanner.
export function startScanner() {
  async function run() {
    if (scanning) {
      return;
    }

    scanning = true;

    try {
      for (const chain of CHAINS) {
        try {
          await scanChain(chain);
        } catch (error) {
          console.error(
            chain.name + " scanner error:",
            error.message
          );
        }
      }

      if (Date.now() - lastMarketRefresh >= 600000) {
        await refreshMarketData();
        lastMarketRefresh = Date.now();
      }

    } catch (error) {
      console.error("Scanner run error:", error.message);

    } finally {
      scanning = false;
    }
  }

  run();
  setInterval(run, 15000);
}
