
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
    factory: "0xca143ce32fe78f1f7019d7d551a6402fc5350c73"
  }
];

const eventInterface = new ethers.Interface([
  "event PairCreated(address indexed token0,address indexed token1,address pair,uint256)"
]);

const eventTopic = ethers.id(
  "PairCreated(address,address,address,uint256)"
);

async function savePair(chain, log) {
  const parsed = eventInterface.parseLog(log);
  const token0 = parsed.args.token0;
  const token1 = parsed.args.token1;
  const pairAddress = parsed.args.pair;

  await pool.query(
    "INSERT INTO pairs (chain, pair_address, token0_address, token1_address, liquidity_status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (chain,pair_address) DO NOTHING",
    [
      chain,
      pairAddress.toLowerCase(),
      token0.toLowerCase(),
      token1.toLowerCase(),
      "unknown"
    ]
  );

  await updateLiquidity(chain, pairAddress);
}

async function updateLiquidity(chain, pairAddress) {
  try {
    const url =
      "https://api.dexscreener.com/latest/dex/pairs/" +
      chain + "/" + pairAddress;

    const response = await fetch(url);

    if (!response.ok) return;

    const data = await response.json();
    const pair = data.pairs?.[0];

    if (!pair) return;

    const liquidity = pair.liquidity?.usd ?? null;

    await pool.query(
      "UPDATE pairs SET token0_symbol=$1, token1_symbol=$2, liquidity_usd=$3, liquidity_status=$4, last_updated=NOW() WHERE chain=$5 AND pair_address=$6",
      [
        pair.baseToken?.symbol || null,
        pair.quoteToken?.symbol || null,
        liquidity,
        liquidity === null ? "unknown" : "available",
        chain,
        pairAddress.toLowerCase()
      ]
    );
  } catch (error) {
    console.error("Liquidity update failed:", error.message);
  }
}

async function scanChain(config) {
  if (!config.rpc) {
    console.error(config.name + " RPC URL missing");
    return;
  }

  const provider = new ethers.JsonRpcProvider(config.rpc);
  await provider.getNetwork();

  await pool.query(
    "CREATE TABLE IF NOT EXISTS scanner_cursors (chain TEXT PRIMARY KEY, last_block BIGINT NOT NULL)"
  );

  const latest = await provider.getBlockNumber();

  const saved = await pool.query(
    "SELECT last_block FROM scanner_cursors WHERE chain=$1",
    [config.name]
  );

  let lastBlock;

  if (saved.rows.length > 0) {
    lastBlock = Number(saved.rows[0].last_block);
  } else {
    lastBlock = Math.max(0, latest - 100);

    await pool.query(
      "INSERT INTO scanner_cursors (chain,last_block) VALUES ($1,$2) ON CONFLICT (chain) DO NOTHING",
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
    try {
      await savePair(config.name, log);
    } catch (error) {
      console.error("Pair save error:", error.message);
    }
  }

  await pool.query(
    "UPDATE scanner_cursors SET last_block=$1 WHERE chain=$2",
    [endBlock, config.name]
  );

  console.log(
    config.name + " scanned block " + endBlock +
    "; found " + logs.length + " pairs"
  );
}

let scanning = false;

export function startScanner() {
  async function run() {
    if (scanning) return;
    scanning = true;

    try {
      for (const config of CHAINS) {
        try {
          await scanChain(config);
        } catch (error) {
          console.error(config.name + " scanner error:", error.message);
        }
      }
    } finally {
      scanning = false;
    }
  }

  run();
  setInterval(run, 15000);
}
