import { pool } from "./db.js";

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
const DISCOVERY_INTERVAL_MS = DEMO_SCANNER_PROFILE ? 10 * 60 * 1000 : 15 * 60 * 1000;
const MARKET_REFRESH_INTERVAL_MS = DEMO_SCANNER_PROFILE ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000;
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
  const response = await fetch(`${API_BASE}${path}`, {
    headers: apiHeaders(),
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GeckoTerminal HTTP ${response.status}: ${detail.slice(0, 250)}`);
  }

  return response.json();
}

function includedResource(included, relationship) {
  const id = relationship?.data?.id;
  return id ? included.find(item => item.id === id) : null;
}

function numeric(value) {
  if (value === null || value === undefined || value === "") return null;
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
    price_usd: numeric(a.base_token_price_usd),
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

async function savePool(network, resource, included = []) {
  const row = pairValues(network, resource, included);
  if (!row.pair_address) return false;

  await pool.query(
    `INSERT INTO pairs (
      chain, pair_address, token0_address, token1_address,
      token0_symbol, token1_symbol, token0_image_url, token1_image_url,
      liquidity_usd, liquidity_status,
      price_usd, volume_24h_usd, price_change_5m, price_change_1h,
      price_change_6h, price_change_24h, buys_24h, sells_24h,
      fdv_usd, market_cap_usd, pair_created_at, dex_id, pair_url,
      market_checked_at, last_updated, zero_liquidity_checks,
      last_zero_liquidity_check_at, zero_liquidity_since, hidden_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
      $19,$20,$21,$22,$23,NOW(),NOW(),
      CASE WHEN $9 = 0 THEN 1 ELSE 0 END,
      CASE WHEN $9 = 0 THEN NOW() ELSE NULL END,
      CASE WHEN $9 = 0 THEN NOW() ELSE NULL END,
      NULL
    )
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
      zero_liquidity_checks = CASE
        WHEN EXCLUDED.liquidity_usd > 0 THEN 0
        WHEN EXCLUDED.liquidity_usd = 0 AND (
          pairs.last_zero_liquidity_check_at IS NULL OR
          pairs.last_zero_liquidity_check_at <= NOW() - INTERVAL '36 hours'
        ) THEN 1
        WHEN EXCLUDED.liquidity_usd = 0 AND
          pairs.last_zero_liquidity_check_at <= NOW() - INTERVAL '20 hours'
        THEN pairs.zero_liquidity_checks + 1
        ELSE pairs.zero_liquidity_checks
      END,
      last_zero_liquidity_check_at = CASE
        WHEN EXCLUDED.liquidity_usd > 0 THEN NULL
        WHEN EXCLUDED.liquidity_usd = 0 AND (
          pairs.last_zero_liquidity_check_at IS NULL OR
          pairs.last_zero_liquidity_check_at <= NOW() - INTERVAL '20 hours'
        ) THEN NOW()
        ELSE pairs.last_zero_liquidity_check_at
      END,
      zero_liquidity_since = CASE
        WHEN EXCLUDED.liquidity_usd > 0 THEN NULL
        WHEN EXCLUDED.liquidity_usd = 0 AND (
          pairs.last_zero_liquidity_check_at IS NULL OR
          pairs.last_zero_liquidity_check_at <= NOW() - INTERVAL '36 hours'
        ) THEN NOW()
        WHEN EXCLUDED.liquidity_usd = 0 THEN COALESCE(pairs.zero_liquidity_since, NOW())
        ELSE pairs.zero_liquidity_since
      END,
      hidden_at = CASE
        WHEN EXCLUDED.liquidity_usd > 0 THEN NULL
        WHEN EXCLUDED.liquidity_usd = 0 AND (
          CASE
            WHEN pairs.last_zero_liquidity_check_at IS NULL OR
                 pairs.last_zero_liquidity_check_at <= NOW() - INTERVAL '36 hours'
            THEN 1
            WHEN pairs.last_zero_liquidity_check_at <= NOW() - INTERVAL '20 hours'
            THEN pairs.zero_liquidity_checks + 1
            ELSE pairs.zero_liquidity_checks
          END
        ) >= 5 THEN COALESCE(pairs.hidden_at, NOW())
        ELSE pairs.hidden_at
      END,
      price_usd = COALESCE(EXCLUDED.price_usd, pairs.price_usd),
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
      last_updated = NOW()`,
    [
      row.chain, row.pair_address, row.token0_address, row.token1_address,
      row.token0_symbol, row.token1_symbol, row.token0_image_url,
      row.token1_image_url, row.liquidity_usd, row.liquidity_status,
      row.price_usd, row.volume_24h_usd,
      row.price_change_5m, row.price_change_1h, row.price_change_6h,
      row.price_change_24h, row.buys_24h, row.sells_24h, row.fdv_usd,
      row.market_cap_usd, row.pair_created_at, row.dex_id, row.pair_url
    ]
  );

  return true;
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

    const resources = data.data || [];
    const included = data.included || [];
    let saved = 0;

    for (const resource of resources) {
      if (await savePool(network, resource, included)) saved++;
    }

    console.log(
      `CDEX ${network.name}: received ${resources.length} new-pool records; saved ${saved}`
    );
    if (resources.length === 0) break;
  }
}

async function refreshNetworkMarketData(network) {
  const result = await pool.query(
    `SELECT pair_address
     FROM pairs
     WHERE chain = $1
     ORDER BY market_checked_at ASC NULLS FIRST, first_seen DESC
     LIMIT $2`,
    [network.id, MAX_MARKET_PAIRS_PER_NETWORK]
  );

  if (!result.rows.length) return;

  const addresses = result.rows.map(row => row.pair_address).join(",");
  const query = new URLSearchParams({
    include: "base_token,quote_token,dex"
  });

  const data = await geckoRequest(
    `/networks/${encodeURIComponent(network.geckoId)}/pools/multi/${addresses}?${query}`
  );

  const included = data.included || [];
  const resources = data.data || [];

  for (const resource of resources) {
    await savePool(network, resource, included);
  }

  await pool.query(
    `UPDATE pairs SET market_checked_at = NOW()
     WHERE chain = $1 AND pair_address = ANY($2::text[])`,
    [network.id, result.rows.map(row => row.pair_address)]
  );

  console.log(`CDEX ${network.name}: refreshed ${resources.length} market records`);
}

let providerNetworksCache = null;
let providerNetworksCheckedAt = 0;
async function getProviderSupportedNetworks() {
  if (providerNetworksCache && Date.now() - providerNetworksCheckedAt < 24 * 60 * 60 * 1000) return providerNetworksCache;
  const response = await geckoRequest("/networks");
  const supportedIds = new Set((response.data || []).map(item => item.id));
  providerNetworksCache = NETWORKS.filter(network => supportedIds.has(network.geckoId));
  providerNetworksCheckedAt = Date.now();
  const unavailable = NETWORKS.filter(network => !supportedIds.has(network.geckoId));
  if (unavailable.length) console.warn("CDEX networks not currently listed by GeckoTerminal:", unavailable.map(network => network.name).join(", "));
  console.log(`CDEX provider supports ${providerNetworksCache.length}/${NETWORKS.length} configured networks`);
  return providerNetworksCache;
}

let running = false;
let lastDiscoveryAt = 0;
let lastMarketRefreshAt = 0;

export async function runScannerCycle() {
  if (running) return;
  running = true;

  try {
    if (!process.env.COINGECKO_API_KEY) {
      console.error("CDEX scanner paused: COINGECKO_API_KEY is missing");
      return;
    }

    const activeNetworks = await getProviderSupportedNetworks();
    if (!activeNetworks.length) return;
    const now = Date.now();

    if (now - lastDiscoveryAt >= DISCOVERY_INTERVAL_MS) {
      for (const network of activeNetworks) {
        try {
          await discoverNetworkPools(network);
        } catch (error) {
          console.error(`CDEX ${network.name} discovery error:`, error.message);
        }
        await sleep(REQUEST_DELAY_MS);
      }
      lastDiscoveryAt = Date.now();
    }

    if (Date.now() - lastMarketRefreshAt >= MARKET_REFRESH_INTERVAL_MS) {
      for (const network of activeNetworks) {
        try {
          await refreshNetworkMarketData(network);
        } catch (error) {
          console.error(`CDEX ${network.name} market refresh error:`, error.message);
        }
        await sleep(REQUEST_DELAY_MS);
      }
      lastMarketRefreshAt = Date.now();
    }
  } catch (error) {
    console.error("CDEX scanner cycle error:", error.message);
  } finally {
    running = false;
  }
}

export function startScanner() {
  runScannerCycle();
  setInterval(runScannerCycle, 30000);
}
