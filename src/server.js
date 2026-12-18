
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

const iface = new ethers.Interface([
  "event PairCreated(address indexed token0,address indexed token1,address pair,uint256)"
]);

const topic = ethers.id(
  "PairCreated(address,address,address,uint256)"
);

async function savePair(chain, log) {
  const parsed = iface.parseLog(log);

  const pairAddress = parsed.args.pair.toLowerCase();
  const token0 = parsed.args.token0.toLowerCase();
  const token1 = parsed.args.token1.toLowerCase();

  await pool.query(
    "INSERT INTO pairs (chain,pair_address,token0_address,token1_address,liquidity_status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (chain,pair_address) DO NOTHING",
    [chain, pairAddress, token0, token1, "unknown"]
  );
}

async function scanChain(config) {
  if (!config.rpc) {
    console.log(config.name + " RPC URL missing");
    return;
  }

  const provider = new ethers.JsonRpcProvider(config.rpc);

  await provider.getNetwork();

  await pool.query(
    "CREATE TABLE IF NOT EXISTS scanner_cursors (chain TEXT PRIMARY KEY,last_block BIGINT NOT NULL)"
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
    topics: [topic]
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
          console.error(
            config.name + " scanner error:",
            error.message
          );
        }
      }
    } finally {
      scanning = false;
    }
  }

  run();
  setInterval(run, 15000);
}
