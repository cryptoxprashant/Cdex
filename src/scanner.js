import { pool } from "./db.js";
import { marketFetch } from "./market-provider.js";
import { createRefreshTracker, loadNetworkPages } from "./market-refresh.js";
export const refreshTracker = createRefreshTracker();

// Canonical CDEX network keys are stable across all three frontend pages.
// GeckoTerminal network IDs are provider-specific and kept separate here.
export const NETWORKS = [
  { id: "ethereum", name: "Ethereum", geckoId: "eth" },
  { id: "bsc", name: "BNB Chain", geckoId: "bsc" },
  { id: "solana", name: "Solana", geckoId: "solana" },
  { id: "base", name: "Base", geckoId: "base" },
  { id: "polygon", name: "Polygon", geckoId: "polygon_pos" },
  { id: "arbitrum", name: "Arbitrum", geckoId: "arbitrum" },
  { id: "avalanche", name: "Avalanche", geckoId: "avax" },
  { id: "optimism", name: "Optimism", geckoId: "optimism" },
  { id: "fantom", name: "Sonic", geckoId: "sonic" },
  { id: "tron", name: "Tron", geckoId: "tron" },
  { id: "robinhood", name: "Robinhood Chain", geckoId: "robinhood" },
  { id: "sui", name: "Sui", geckoId: "sui" },
  { id: "ton", name: "TON", geckoId: "ton" },
  { id: "aptos", name: "Aptos", geckoId: "aptos" },
  { id: "sei", name: "Sei", geckoId: "sei" },
  { id: "zksync", name: "zkSync Era", geckoId: "zksync" },
  { id: "linea", name: "Linea", geckoId: "linea" },
  { id: "scroll", name: "Scroll", geckoId: "scroll" },
  { id: "mantle", name: "Mantle", geckoId: "mantle" },
  { id: "berachain", name: "Berachain", geckoId: "berachain" }
];

const API_BASE = "https://api.coingecko.com/api/v3/onchain";
const REQUEST_DELAY_MS = 6500;
// A 20-network scan is deliberately paced to keep monthly API usage predictable.
const DEMO_SCANNER_PROFILE = process.env.CDEX_SCANNER_PROFILE !== "standard";
const DISCOVERY_INTERVAL_MS = DEMO_SCANNER_PROFILE ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000;
const MARKET_REFRESH_INTERVAL_MS = DEMO_SCANNER_PROFILE ? 4 * 60 * 60 * 1000 : 60 * 60 * 1000;
const MAX_DISCOVERY_PAGES = 1;
const MAX_MARKET_PAIRS_PER_NETWORK = 30;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function apiHeaders() {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not configured");
  return {
    "x-cg-demo-api-key": key,
    accept: "application/json"
  };
}

async function geckoRequest(path) {
  const response = await marketFetch(`${API_BASE}${path}`, {
    headers: apiHeaders(),
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    throw new Error(`Market provider HTTP ${response.status}`);
  }

  return response.json();
}

function includedResource(included, relationship) {
  const id = relationship?.data?.id;
  return id ? included.find(item => item.id === id) : null;
}

function numeric(value) {
  if (value === null || value === undefined || value === "") return null;
  if (!["number", "string"].includes(typeof value) || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pairValues(network, resource, included = []) {
  const a = resource.attributes || {};
  const rel = resource.relationships || {};
  const base = includedResource(included, rel.base_token);
  const quote = includedResource(included, rel.quote_token);
  const dex = includedResource(included, rel.dex);

  const baseAddress = base?.attributes?.address || null;
  const quoteAddress = quote?.attributes?.address || null;
  const baseSymbol = base?.attributes?.symbol || null;
  const quoteSymbol = quote?.attributes?.symbol || null;
  const baseImageUrl = base?.attributes?.image_url || null;
  const quoteImageUrl = quote?.attributes?.image_url || null;

  // CDEX stores token0 as the base token returned by GeckoTerminal.
  const tx = a.transactions?.h24 || {};
  const changes = a.price_change_percentage || {};

  return {
    chain: network.id,
    pair_address: a.address || null,
    token0_address: baseAddress,
    token1_address: quoteAddress,
    token0_symbol: baseSymbol,
    token1_symbol: quoteSymbol,
    token0_image_url: baseImageUrl,
    token1_image_url: quoteImageUrl,
    liquidity_usd: numeric(a.reserve_in_usd),
    liquidity_status: numeric(a.reserve_in_usd) === null ? "unknown" : "available",
    // token0 is GeckoTerminal base; token1 is GeckoTerminal quote.
    token0_price_usd: numeric(a.base_token_price_usd),
    token1_price_usd: numeric(a.quote_token_price_usd),
    price_usd: numeric(a.base_token_price_usd), // legacy field remains token0/base price
    volume_24h_usd: numeric(a.volume_usd?.h24),
    price_change_5m: numeric(changes.m5),
    price_change_1h: numeric(changes.h1),
    price_change_6h: numeric(changes.h6),
    price_change_24h: numeric(changes.h24),
    buys_24h: numeric(tx.buys),
    sells_24h: numeric(tx.sells),
    fdv_usd: numeric(a.fdv_usd),
    market_cap_usd: numeric(a.market_cap_usd),
    pair_created_at: validDate(a.pool_created_at),
    dex_id: dex?.attributes?.name || rel.dex?.data?.id || null,
    pair_url: a.geckoterminal_url || null
  };
}

export async function savePool(network, resource, included = [], database = pool) {
  const result = await savePoolBatch(network, [resource], included, database);
  return { saved: result.saved > 0, changed: result.changed > 0 };
}
export async function savePoolBatch(network, resources, included = [], database = pool) {
  const rows = [...new Map(resources.map(resource => pairValues(network, resource, included))
    .filter(row => row.pair_address && ![row.price_usd, row.liquidity_usd, row.volume_24h_usd]
      .some(value => value === null || value < 0)).map(row => [row.pair_address, row])).values()];
  if (!rows.length) return { saved: 0, changed: 0 };
  if (rows.length > 30) throw new Error("Pool write batch exceeds limit");
  const placeholders = rows.map((_, index) => "(" + Array.from({ length: 25 }, (_, field) => "$" + (index * 25 + field + 1)).join(",") + ",NOW(),NOW())").join(",");
  const values = rows.flatMap(row => [
      row.chain, row.pair_address, row.token0_address, row.token1_address,
      row.token0_symbol, row.token1_symbol, row.token0_image_url,
      row.token1_image_url, row.liquidity_usd, row.liquidity_status,
      row.price_usd, row.token0_price_usd, row.token1_price_usd, row.volume_24h_usd,
      row.price_change_5m, row.price_change_1h, row.price_change_6h,
      row.price_change_24h, row.buys_24h, row.sells_24h, row.fdv_usd,
      row.market_cap_usd, row.pair_created_at, row.dex_id, row.pair_url
  ]);
  const result = await database.query(
    `INSERT INTO pairs (
      chain, pair_address, token0_address, token1_address,
      token0_symbol, token1_symbol, token0_image_url, token1_image_url,
      liquidity_usd, liquidity_status,
      price_usd, token0_price_usd, token1_price_usd, volume_24h_usd, price_change_5m, price_change_1h,
      price_change_6h, price_change_24h, buys_24h, sells_24h,
      fdv_usd, market_cap_usd, pair_created_at, dex_id, pair_url,
      market_checked_at, last_updated
    ) VALUES ${placeholders}
    ON CONFLICT (chain, pair_address) DO UPDATE SET
      token0_address = COALESCE(EXCLUDED.token0_address, pairs.token0_address),
      token1_address = COALESCE(EXCLUDED.token1_address, pairs.token1_address),
      token0_symbol = COALESCE(EXCLUDED.token0_symbol, pairs.token0_symbol),
      token1_symbol = COALESCE(EXCLUDED.token1_symbol, pairs.token1_symbol),
      token0_image_url = COALESCE(EXCLUDED.token0_image_url, pairs.token0_image_url),
      token1_image_url = COALESCE(EXCLUDED.token1_image_url, pairs.token1_image_url),
      liquidity_usd = COALESCE(EXCLUDED.liquidity_usd, pairs.liquidity_usd),
      liquidity_status = CASE
        WHEN EXCLUDED.liquidity_usd IS NOT NULL THEN 'available'
        ELSE pairs.liquidity_status
      END,
      price_usd = COALESCE(EXCLUDED.price_usd, pairs.price_usd),
      token0_price_usd = COALESCE(EXCLUDED.token0_price_usd, pairs.token0_price_usd),
      token1_price_usd = COALESCE(EXCLUDED.token1_price_usd, pairs.token1_price_usd),
      volume_24h_usd = COALESCE(EXCLUDED.volume_24h_usd, pairs.volume_24h_usd),
      price_change_5m = COALESCE(EXCLUDED.price_change_5m, pairs.price_change_5m),
      price_change_1h = COALESCE(EXCLUDED.price_change_1h, pairs.price_change_1h),
      price_change_6h = COALESCE(EXCLUDED.price_change_6h, pairs.price_change_6h),
      price_change_24h = COALESCE(EXCLUDED.price_change_24h, pairs.price_change_24h),
      buys_24h = COALESCE(EXCLUDED.buys_24h, pairs.buys_24h),
      sells_24h = COALESCE(EXCLUDED.sells_24h, pairs.sells_24h),
      fdv_usd = COALESCE(EXCLUDED.fdv_usd, pairs.fdv_usd),
      market_cap_usd = COALESCE(EXCLUDED.market_cap_usd, pairs.market_cap_usd),
      pair_created_at = COALESCE(EXCLUDED.pair_created_at, pairs.pair_created_at),
      dex_id = COALESCE(EXCLUDED.dex_id, pairs.dex_id),
      pair_url = COALESCE(EXCLUDED.pair_url, pairs.pair_url),
      market_checked_at = NOW(),
      last_updated = NOW()
    WHERE ROW(pairs.token0_address, pairs.token1_address, pairs.token0_symbol, pairs.token1_symbol, pairs.token0_image_url, pairs.token1_image_url, pairs.liquidity_usd, pairs.price_usd, pairs.token0_price_usd, pairs.token1_price_usd, pairs.volume_24h_usd, pairs.price_change_5m, pairs.price_change_1h, pairs.price_change_6h, pairs.price_change_24h, pairs.buys_24h, pairs.sells_24h, pairs.fdv_usd, pairs.market_cap_usd, pairs.pair_created_at, pairs.dex_id, pairs.pair_url)
      IS DISTINCT FROM ROW(COALESCE(EXCLUDED.token0_address, pairs.token0_address), COALESCE(EXCLUDED.token1_address, pairs.token1_address), COALESCE(EXCLUDED.token0_symbol, pairs.token0_symbol), COALESCE(EXCLUDED.token1_symbol, pairs.token1_symbol), COALESCE(EXCLUDED.token0_image_url, pairs.token0_image_url), COALESCE(EXCLUDED.token1_image_url, pairs.token1_image_url), COALESCE(EXCLUDED.liquidity_usd, pairs.liquidity_usd), COALESCE(EXCLUDED.price_usd, pairs.price_usd), COALESCE(EXCLUDED.token0_price_usd, pairs.token0_price_usd), COALESCE(EXCLUDED.token1_price_usd, pairs.token1_price_usd), COALESCE(EXCLUDED.volume_24h_usd, pairs.volume_24h_usd), COALESCE(EXCLUDED.price_change_5m, pairs.price_change_5m), COALESCE(EXCLUDED.price_change_1h, pairs.price_change_1h), COALESCE(EXCLUDED.price_change_6h, pairs.price_change_6h), COALESCE(EXCLUDED.price_change_24h, pairs.price_change_24h), COALESCE(EXCLUDED.buys_24h, pairs.buys_24h), COALESCE(EXCLUDED.sells_24h, pairs.sells_24h), COALESCE(EXCLUDED.fdv_usd, pairs.fdv_usd), COALESCE(EXCLUDED.market_cap_usd, pairs.market_cap_usd), COALESCE(EXCLUDED.pair_created_at, pairs.pair_created_at), COALESCE(EXCLUDED.dex_id, pairs.dex_id), COALESCE(EXCLUDED.pair_url, pairs.pair_url))
      OR pairs.liquidity_status IS DISTINCT FROM EXCLUDED.liquidity_status
    RETURNING TRUE AS changed`, values
  );
  // PostgreSQL returns no row on an unchanged ON CONFLICT WHERE branch.
  // A validated unchanged row is still a successful observation, not an error.
  return { saved: rows.length, changed: result.rows.length };
}

async function discoverNetworkPools(network) {
  for (let page = 1; page <= MAX_DISCOVERY_PAGES; page++) {
    const query = new URLSearchParams({
      include: "base_token,quote_token,dex",
      page: String(page)
    });

    const data = await geckoRequest(
      `/networks/${encodeURIComponent(network.geckoId)}/new_pools?${query}`
    );

    if (!Array.isArray(data?.data) || (data.included !== undefined && !Array.isArray(data.included))) throw new Error("Invalid discovery response");
    const resources = data.data;
    const included = data.included || [];
    const { saved } = await savePoolBatch(network, resources, included);

    console.log(
      `CDEX ${network.name}: received ${resources.length} new-pool records; saved ${saved}`
    );
    if (resources.length === 0) break;
  }
}

async function refreshNetworkMarketData(network) {
  const result = await pool.query(
    `SELECT chain, pair_address, pair_created_at, volume_24h_usd, market_checked_at
     FROM pairs WHERE chain = $1
     ORDER BY market_checked_at ASC NULLS FIRST, first_seen DESC LIMIT $2`,
    [network.id, MAX_MARKET_PAIRS_PER_NETWORK * 4]
  );
  const stats = await refreshTracker.refresh({
    chain: network.id, rows: result.rows,
    request: addresses => geckoRequest(
      `/networks/${encodeURIComponent(network.geckoId)}/pools/multi/${addresses.map(encodeURIComponent).join(",")}?include=base_token,quote_token,dex`
    ),
    save: (resource, included) => savePool(network, resource, included)
  });
  // Counts/status only: never log response bodies, credentials or wallet data.
  console.info("CDEX market refresh", { network: network.id, ...stats });
}

let providerNetworksCache = null;
let providerNetworksCheckedAt = 0;
async function getProviderSupportedNetworks() {
  if (providerNetworksCache && Date.now() - providerNetworksCheckedAt < 24 * 60 * 60 * 1000) return providerNetworksCache;
  const next = await loadNetworkPages(geckoRequest, NETWORKS);
  if (!next.length) throw new Error("Provider returned no configured networks");
  providerNetworksCache = next;
  providerNetworksCheckedAt = Date.now();
  const unavailable = NETWORKS.filter(network => !providerNetworksCache.some(active => active.id === network.id));
  if (unavailable.length) console.warn("CDEX networks not currently listed by GeckoTerminal:", unavailable.map(network => network.name).join(", "));
  console.log(`CDEX provider supports ${providerNetworksCache.length}/${NETWORKS.length} configured networks`);
  return providerNetworksCache;
}

let running = false;
const scheduling = new Map();
let cursor = 0;
export function scannerStatus() {
  return { durable: false, running, profile: DEMO_SCANNER_PROFILE ? "demo" : "standard",
    discovery_interval_ms: DISCOVERY_INTERVAL_MS, market_interval_ms: MARKET_REFRESH_INTERVAL_MS,
    network_eligibility_checked_at: providerNetworksCheckedAt ? new Date(providerNetworksCheckedAt).toISOString() : null,
    eligible_networks: providerNetworksCache?.map(n => n.id) || null,
    networks: Object.fromEntries([...scheduling].map(([id,state]) => [id, structuredClone(state)])) };
}
export async function runScannerCycle() {
  if (running) return;
  running = true;
  try {
    if (!process.env.COINGECKO_API_KEY) { console.error("CDEX scanner paused: credential not configured"); return; }
    let activeNetworks;
    try { activeNetworks = await getProviderSupportedNetworks(); }
    catch {
      if (!providerNetworksCache) throw new Error("Network eligibility unavailable");
      activeNetworks = providerNetworksCache;
    }
    if (!activeNetworks.length) return;
    const ordered = [...activeNetworks.slice(cursor), ...activeNetworks.slice(0, cursor)];
    cursor = (cursor + 1) % activeNetworks.length;
    for (const network of ordered) {
      const state = scheduling.get(network.id) || {};
      scheduling.set(network.id, state);
      for (const [name, interval, operation] of [
        ["discovery", DISCOVERY_INTERVAL_MS, discoverNetworkPools],
        ["market", MARKET_REFRESH_INTERVAL_MS, refreshNetworkMarketData]
      ]) {
        const previous = state[name] || { failures: 0, next_attempt_at_ms: 0 };
        if (previous.next_attempt_at_ms > Date.now()) continue;
        const attemptedAt = new Date().toISOString();
        try {
          await operation(network);
          state[name] = { failures: 0, last_attempted_at: attemptedAt,
            last_completed_at: new Date().toISOString(), next_attempt_at_ms: Date.now() + interval };
        } catch {
          const failures = previous.failures + 1;
          state[name] = { ...previous, failures, last_attempted_at: attemptedAt,
            next_attempt_at_ms: Date.now() + Math.min(15 * 60000, 60000 * 2 ** Math.min(failures - 1, 4)) };
          console.warn("CDEX market operation failed", { network: network.id, operation: name });
        }
        await sleep(REQUEST_DELAY_MS);
      }
    }
  } catch { console.error("CDEX scanner cycle incomplete"); }
  finally { running = false; }
}
export function startScanner() {
  runScannerCycle();
  setInterval(runScannerCycle, 30000);
}
