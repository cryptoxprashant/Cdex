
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
    // Some older tokens use bytes32 for symbol().
  }

  try {
    const iface = new ethers.Interface([
      "function symbol() view returns (bytes32)"
    ]);

    const result = await provider.call({
      to: address,
      data: iface.encodeFunctionData("symbol")
    });

    const decoded = iface.decodeFunctionResult("symbol", result)[0];
    return ethers.decodeBytes32String(decoded).trim() || null;
  } catch (error) {
    return null;
  }
}

async function updateLiquidity(
  chain,
  pairAddress,
  token0Address,
  token1Address
) {
  try {
    const response = await fetch(
      `https://api.dexscreener.com/latest/dex/pairs/${chain}/${pairAddress}`
    );

    if (!response.ok) return;

    const data = await response.json();
    const pair = data.pairs?.[0];

    if (!pair) return;

    const baseAddress = pair.baseToken?.address?.toLowerCase();
    const quoteAddress = pair.quoteToken?.address?.toLowerCase();

    let symbol0 = null;
    let symbol1 = null;

    if (baseAddress === token0Address) {
      symbol0 = pair.baseToken?.symbol || null;
    } else if (baseAddress === token1Address) {
      symbol1 = pair.baseToken?.symbol || null;
    }

    if (quoteAddress === token0Address) {
      symbol0 = pair.quoteToken?.symbol || null;
    } else if (quoteAddress === token1Address) {
      symbol1 = pair.quoteToken?.symbol || null;
    }

    await pool.query(
      `UPDATE pairs SET
        token0_symbol = COALESCE(token0_symbol, $1),
        token1_symbol = COALESCE(token1_symbol, $2),
        liquidity_usd = $3,
        liquidity_status = $4,
        last_updated = NOW()
       WHERE chain = $5 AND pair_address = $6`,
      [
        symbol0,
        symbol1,
        pair.liquidity?.usd ?? null,
        pair.liquidity?.usd == null ? "unknown" : "available",
        chain,
        pairAddress.toLowerCase()
      ]
    );
  } catch (error) {
    console.error("Liquidity update failed:", error.message);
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
    [
      chain,
      pairAddress,
      token0,
      token1,
      symbol0,
      symbol1
    ]
  );

  await updateLiquidity(chain, pairAddress, token0, token1);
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
    } finally {
      scanning = false;
    }
  }

  run();
  setInterval(run, 15000);
}
