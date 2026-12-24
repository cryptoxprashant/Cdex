import { marketFetch, marketProvider } from "./market-provider.js";
import express from "express";
import { pool, initializeDatabase } from "./db.js";
import { initializeCommerceDatabase } from "./commerce-db.js";
import { NETWORKS, startScanner, refreshTracker, scannerStatus } from "./scanner.js";
import { registerPaymentRoutes, requireWalletSession, requireActiveCommunityMember } from "./payments.js";
import { registerModerationRoutes } from "./moderation.js";
import { startAutomaticPaymentMonitor } from "./payment-monitor.js";
import { registerAdminPaymentRoutes } from "./admin-payments.js";
import { registerCommerceRoutes } from "./commerce.js";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { isAddress } from "ethers";

const app = express();
// Render terminates TLS and forwards one trusted proxy hop; required for safe client IP rate limiting.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 10000;

app.use(helmet());
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/", (req, res) => {
  res.json({ name: "CDEX API", status: "running" });
});

app.get("/api/wallet/session", requireWalletSession, (req, res) => {
  res.json({ wallet_address: req.walletSession.wallet_address, chain: req.walletSession.chain });
});


registerPaymentRoutes(app);
registerModerationRoutes(app);
registerAdminPaymentRoutes(app);
registerCommerceRoutes(app);

const communityPostLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false
});

async function requireKnownTokenRoom(req, res, next) {
  try {
    const tokenChain = String(req.params.tokenChain || "").toLowerCase();
    const tokenAddress = String(req.params.tokenAddress || "").trim();
    if (!NETWORKS.some(item => item.id === tokenChain) || !tokenAddress || tokenAddress.length > 128) {
      return res.status(400).json({ error: "Invalid token room" });
    }
    // Rooms are created logically on demand for discovered tokens; messages remain isolated by chain + token address.
    const result = await pool.query(
      `SELECT 1 FROM pairs
       WHERE chain=$1 AND (
         lower(token0_address)=lower($2) OR lower(token1_address)=lower($2)
       ) LIMIT 1`,
      [tokenChain, tokenAddress]
    );
    if (!result.rows.length) return res.status(404).json({ error: "Token not found in CDEX markets" });
    next();
  } catch {
    res.status(500).json({ error: "Unable to verify token market listing" });
  }
}

app.get("/api/community/profile", requireWalletSession, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT nickname FROM community_member_profiles WHERE lower(wallet_address)=lower($1) AND chain=$2 LIMIT 1`,
      [req.walletSession.wallet_address, req.walletSession.chain]
    );
    res.json({ nickname: result.rows[0]?.nickname || "" });
  } catch { res.status(500).json({ error: "Unable to load community nickname" }); }
});

app.put("/api/community/profile", requireWalletSession, async (req, res) => {
  try {
    const nickname = String(req.body?.nickname || "").trim().replace(/\s+/g, " ");
    if (nickname.length < 2 || nickname.length > 24 || /[<>]/.test(nickname)) return res.status(400).json({ error: "Nickname must be 2–24 characters and cannot contain angle brackets" });
    const result = await pool.query(
      `INSERT INTO community_member_profiles (wallet_address, chain, nickname) VALUES ($1,$2,$3)
       ON CONFLICT (wallet_address, chain) DO UPDATE SET nickname=EXCLUDED.nickname, updated_at=NOW() RETURNING nickname`,
      [req.walletSession.wallet_address, req.walletSession.chain, nickname]
    );
    res.json({ nickname: result.rows[0].nickname });
  } catch { res.status(500).json({ error: "Unable to save community nickname" }); }
});
app.get("/api/community/:tokenChain/:tokenAddress/messages",
  requireWalletSession, requireKnownTokenRoom, requireActiveCommunityMember, async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const result = await pool.query(
        `SELECT m.id, COALESCE(p.nickname, 'CDEX Member') AS nickname, m.chain, m.body, m.reply_to_id, m.created_at
         FROM community_messages m
         LEFT JOIN community_member_profiles p ON lower(p.wallet_address)=lower(m.wallet_address) AND p.chain=m.chain
         WHERE m.token_chain=$1 AND lower(m.token_address)=lower($2) AND m.deleted_at IS NULL
         ORDER BY m.created_at DESC, m.id DESC LIMIT $3`,
        [String(req.params.tokenChain).toLowerCase(), req.params.tokenAddress, limit]
      );
      res.json(result.rows.reverse());
    } catch {
      res.status(500).json({ error: "Unable to load token community messages" });
    }
  }
);

app.post("/api/community/:tokenChain/:tokenAddress/messages",
  communityPostLimiter, requireWalletSession, requireKnownTokenRoom, requireActiveCommunityMember, async (req, res) => {
    try {
      const body = String(req.body?.body || "").trim();
      const replyToId = req.body?.reply_to_id == null ? null : Number(req.body.reply_to_id);
      if (!body || body.length > 2000) return res.status(400).json({ error: "Message must contain 1 to 2000 characters" });
      const tokenChain = String(req.params.tokenChain).toLowerCase();
      const tokenAddress = req.params.tokenAddress;
      if (replyToId !== null) {
        if (!Number.isSafeInteger(replyToId) || replyToId < 1) return res.status(400).json({ error: "Invalid reply target" });
        const parent = await pool.query(
          `SELECT id FROM community_messages WHERE id=$1 AND token_chain=$2
           AND lower(token_address)=lower($3) AND deleted_at IS NULL`,
          [replyToId, tokenChain, tokenAddress]
        );
        if (!parent.rows.length) return res.status(404).json({ error: "Reply target not found in this token room" });
      }
      const result = await pool.query(
        `INSERT INTO community_messages
         (wallet_address, chain, token_chain, token_address, body, reply_to_id)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id, chain, token_chain, token_address, body, reply_to_id, created_at`,
        [req.walletSession.wallet_address, req.walletSession.chain, tokenChain, tokenAddress, body, replyToId]
      );
      const profile = await pool.query(
        `SELECT nickname FROM community_member_profiles WHERE lower(wallet_address)=lower($1) AND chain=$2 LIMIT 1`,
        [req.walletSession.wallet_address, req.walletSession.chain]
      );
      res.status(201).json({ ...result.rows[0], nickname: profile.rows[0]?.nickname || "CDEX Member" });
    } catch {
      res.status(500).json({ error: "Unable to publish token community message" });
    }
  }
);

// One canonical network list for all CDEX pages.
app.get("/api/market/status", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ provider: marketProvider.status(), scanner: scannerStatus(), refresh: refreshTracker.status() });
});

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

// Shared token-price service: resolve by the selected token contract, never by
// assuming the pool's base/quote orientation. Short cache + request coalescing
// keeps the Demo API budget predictable while exposing explicit data freshness.
const marketPriceCache = new Map();
const marketPriceRequests = new Map();
const marketPriceLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const MARKET_PRICE_CACHE_MS = 15000;
const MARKET_PRICE_STALE_MAX_MS = 120000;
const finiteNonNegative = value => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};
const finitePositive = value => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};
const mappedValue = (object, address) => {
  if (!object || typeof object !== "object") return null;
  const evm = /^0x[0-9a-f]{40}$/i.test(address);
  const key = Object.keys(object).find(item => evm ? item.toLowerCase() === address.toLowerCase() : item === address);
  return key ? object[key] : null;
};

app.get("/api/market/price/:chain/:tokenAddress", marketPriceLimiter, async (req, res) => {
  const chain = String(req.params.chain || "").toLowerCase();
  const tokenAddress = String(req.params.tokenAddress || "").trim();
  const network = NETWORKS.find(item => item.id === chain);
  if (!network) return res.status(400).json({ error: "Unsupported network" });
  if (!tokenAddress || tokenAddress.length > 128 || /[/?#]/.test(tokenAddress)) {
    return res.status(400).json({ error: "Invalid token address" });
  }
  if (!process.env.COINGECKO_API_KEY) {
    return res.status(503).json({ error: "Market data provider is not configured" });
  }

  const key = chain + ":" + tokenAddress;
  const cached = marketPriceCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < MARKET_PRICE_CACHE_MS) {
    res.set("X-CDEX-Price-Cache", "HIT");
    return res.json({ ...cached.value, cache: "hit" });
  }

  try {
    let pending = marketPriceRequests.get(key);
    if (!pending) {
      pending = (async () => {
        const params = new URLSearchParams({
          include_market_cap: "true",
          include_24hr_vol: "true",
          include_24hr_price_change: "true",
          include_total_reserve_in_usd: "true"
        });
        const url = `https://api.coingecko.com/api/v3/onchain/simple/networks/${encodeURIComponent(network.geckoId)}/token_price/${encodeURIComponent(tokenAddress)}?${params}`;
        const response = await marketFetch(url, {
          headers: { "x-cg-demo-api-key": process.env.COINGECKO_API_KEY, accept: "application/json" },
          signal: AbortSignal.timeout(15000)
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(body?.errors?.[0]?.detail || body?.error || "Market price provider request failed");
          error.status = response.status === 429 ? 429 : 502;
          throw error;
        }
        const attrs = body?.data?.attributes || {};
        const price = finitePositive(mappedValue(attrs.token_prices, tokenAddress));
        if (price === null) {
          const error = new Error("No valid USD price is currently available for this token address");
          error.status = 404;
          throw error;
        }
        const fetchedAt = Date.now();
        const lastTradeRaw = mappedValue(attrs.last_trade_timestamp, tokenAddress);
        const lastTradeAt = lastTradeRaw ? new Date(lastTradeRaw).toISOString() : null;
        const value = {
          chain,
          network: network.geckoId,
          token_address: tokenAddress,
          price_usd: price,
          market_cap_usd: finiteNonNegative(mappedValue(attrs.market_cap_usd, tokenAddress)),
          volume_24h_usd: finiteNonNegative(mappedValue(attrs.h24_volume_usd, tokenAddress)),
          price_change_24h: (() => {
            const value = mappedValue(attrs.h24_price_change_percentage, tokenAddress);
            return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
          })(),
          liquidity_usd: finiteNonNegative(mappedValue(attrs.total_reserve_in_usd, tokenAddress)),
          last_trade_at: lastTradeAt,
          source: "GeckoTerminal On-chain API",
          fetched_at: new Date(fetchedAt).toISOString(),
          stale: false
        };
        marketPriceCache.set(key, { value, fetchedAt });
        if (marketPriceCache.size > 2000) {
          for (const [cacheKey, entry] of marketPriceCache) {
            if (Date.now() - entry.fetchedAt > MARKET_PRICE_STALE_MAX_MS) marketPriceCache.delete(cacheKey);
          }
          if (marketPriceCache.size > 2000) marketPriceCache.delete(marketPriceCache.keys().next().value);
        }
        return value;
      })();
      marketPriceRequests.set(key, pending);
    } else {
      res.set("X-CDEX-Price-Cache", "COALESCED");
    }

    const value = await pending;
    res.set("X-CDEX-Price-Cache", "MISS");
    return res.json({ ...value, cache: "miss" });
  } catch (error) {
    const stale = marketPriceCache.get(key);
    if (stale && Date.now() - stale.fetchedAt <= MARKET_PRICE_STALE_MAX_MS) {
      res.set("X-CDEX-Price-Cache", "STALE");
      return res.json({
        ...stale.value,
        stale: true,
        stale_age_ms: Date.now() - stale.fetchedAt,
        warning: "Provider refresh failed; showing the last known valid price."
      });
    }
    return res.status(error.status || 502).json({
      error: error.message || "Unable to load token market price.",
      provider_status: error.status || null
    });
  } finally {
    marketPriceRequests.delete(key);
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
    const response = await marketFetch(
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



const GOPLUS_EVM_CHAIN_IDS = Object.freeze({
  ethereum: "1", bsc: "56", base: "8453", polygon: "137",
  arbitrum: "42161", avalanche: "43114", optimism: "10",
  fantom: "146", robinhood: "4663", zksync: "324",
  linea: "59144", scroll: "534352", mantle: "5000",
  berachain: "80094"
});
const GOPLUS_SPECIAL_CHAINS = Object.freeze({
  solana: "solana", sui: "sui", tron: "tron"
});
const GOPLUS_UNSUPPORTED_CHAINS = Object.freeze({
  aptos: "GoPlus does not currently list an Aptos token-security endpoint.",
  ton: "GoPlus does not currently list a TON token-security endpoint.",
  sei: "GoPlus does not currently list a Sei token-security endpoint."
});
const shieldCache = new Map();
const shieldLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

function normalizeGoPlusToken(token, chain, address, provider) {
  const solana = chain === "solana";
  const sui = chain === "sui";
  const checks = solana ? {
    mintable: token.mint_authority != null && token.mint_authority !== "" && token.mint_authority_disabled !== "1" ? "1" : token.mint_authority_disabled === "1" ? "0" : null,
    freeze_authority: token.freeze_authority != null && token.freeze_authority !== "" ? "1" : token.freeze_authority === null ? "0" : null,
    close_authority: token.close_authority != null && token.close_authority !== "" ? "1" : token.close_authority === null ? "0" : null,
    mutable_metadata: token.mutable_metadata ?? token.is_mutable ?? null,
    transfer_fee: token.transfer_fee_enable ?? token.transfer_fee ?? null,
    transfer_hook: token.transfer_hook ?? null,
    non_transferable: token.non_transferable ?? null,
    default_frozen: token.default_account_state ?? null
  } : sui ? {
    mintable: token.mint_capability != null ? "1" : token.is_mintable ?? null,
    upgradeable: token.upgrade_capability != null ? "1" : token.is_upgradeable ?? null,
    mutable_metadata: token.metadata_mutable ?? token.is_mutable ?? null,
    blacklist_function: token.blacklist_capability ?? token.has_blacklist ?? null
  } : {
    open_source: token.is_open_source ?? null,
    honeypot: token.is_honeypot ?? null,
    cannot_buy: token.cannot_buy ?? null,
    cannot_sell_all: token.cannot_sell_all ?? null,
    buy_tax: token.buy_tax ?? null,
    sell_tax: token.sell_tax ?? null,
    mintable: token.is_mintable ?? null,
    proxy: token.is_proxy ?? null,
    hidden_owner: token.hidden_owner ?? null,
    ownership_reclaimable: token.can_take_back_ownership ?? null,
    owner_can_change_balances: token.owner_change_balance ?? null,
    blacklist_function: token.is_blacklisted ?? null,
    transfer_pausable: token.transfer_pausable ?? null,
    slippage_modifiable: token.slippage_modifiable ?? null,
    selfdestruct: token.selfdestruct ?? null
  };
  return {
    chain, address, provider, checked_at: new Date().toISOString(),
    checks,
    owner_address: token.owner_address || token.mint_authority || null,
    creator_address: token.creator_address || token.creator || null,
    holder_count: token.holder_count ?? null,
    total_supply: token.total_supply ?? token.supply ?? null,
    owner_percent: token.owner_percent ?? null,
    creator_percent: token.creator_percent ?? null,
    holders: Array.isArray(token.holders) ? token.holders.slice(0, 10).map(holder => ({
      address: holder.address || holder.owner || null,
      percent: holder.percent ?? holder.percentage ?? null,
      tag: holder.tag || holder.label || null,
      is_contract: holder.is_contract ?? null,
      is_locked: holder.is_locked ?? null,
      locked_detail: Array.isArray(holder.locked_detail) ? holder.locked_detail : []
    })) : [],
    lp_holder_count: token.lp_holder_count ?? null,
    lp_total_supply: token.lp_total_supply ?? null,
    lp_holders: Array.isArray(token.lp_holders) ? token.lp_holders.slice(0, 10).map(holder => ({
      address: holder.address || null, percent: holder.percent ?? null,
      tag: holder.tag || null, is_contract: holder.is_contract ?? null,
      is_locked: holder.is_locked ?? null,
      locked_detail: Array.isArray(holder.locked_detail) ? holder.locked_detail : [],
      nft_list: Array.isArray(holder.NFT_list) ? holder.NFT_list : []
    })) : [],
    dex: Array.isArray(token.dex) ? token.dex.slice(0, 10).map(pool => ({
      name: pool.name || null, pair: pool.pair || null,
      liquidity: pool.liquidity ?? null, liquidity_type: pool.liquidity_type || null,
      pool_fee: pool.pool_fee ?? null
    })) : [],
    note: token.note || null,
    provider_fields: (solana || sui) ? token : undefined
  };
}

app.get("/api/security/:chain/:address", shieldLimiter, async (req, res) => {
  const chain = String(req.params.chain || "").toLowerCase();
  const address = String(req.params.address || "").trim();
  const evmChainId = GOPLUS_EVM_CHAIN_IDS[chain];
  const specialChain = GOPLUS_SPECIAL_CHAINS[chain];
  if (!evmChainId && !specialChain) {
    const message = GOPLUS_UNSUPPORTED_CHAINS[chain] || "Automated token security checks are not configured for this network.";
    return res.status(501).json({ error: message, chain, provider: "GoPlus Token Security API", supported: false });
  }
  if (evmChainId && !isAddress(address)) return res.status(400).json({ error: "A valid EVM token contract address is required." });
  if (chain === "solana" && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return res.status(400).json({ error: "A valid Solana token mint address is required." });
  if (chain === "tron" && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return res.status(400).json({ error: "A valid TRON contract address is required." });
  if (chain === "sui" && !/^(0x)?[0-9a-fA-F]{64}$/.test(address) && !/^[A-Za-z0-9_]+::[A-Za-z0-9_]+::[A-Za-z0-9_]+$/.test(address)) return res.status(400).json({ error: "A valid Sui coin type or object address is required." });

  const cacheKey = chain + ":" + address.toLowerCase();
  const cached = shieldCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.set("X-CDEX-Cache", "HIT");
    return res.json(cached.value);
  }

  try {
    const endpoint = evmChainId
      ? "token_security/" + evmChainId
      : specialChain + "/token_security";
    const url = "https://api.gopluslabs.io/api/v1/" + endpoint +
      "?contract_addresses=" + encodeURIComponent(address);
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || String(body?.code) !== "1") {
      const status = response.status === 429 ? 429 : response.status === 401 || response.status === 403 ? 502 : 502;
      return res.status(status).json({
        error: "The token security provider did not return a verified result.",
        provider_status: response.status || null,
        provider_message: body?.message || null
      });
    }
    const results = body?.result || {};
    const token = results[address] || results[address.toLowerCase()] ||
      results[address.toUpperCase()] || (Object.values(results)[0] && typeof Object.values(results)[0] === "object" ? Object.values(results)[0] : null);
    if (!token) return res.status(404).json({ error: "No security report is currently available for this contract." });

    const value = normalizeGoPlusToken(token, chain, address,
      "GoPlus " + (evmChainId ? "Token Security API" : chain.toUpperCase() + " Token Security API"));
    value.chain_id = evmChainId || specialChain;
    value.supported = true;
    shieldCache.set(cacheKey, { value, expiresAt: Date.now() + 5 * 60 * 1000 });
    if (shieldCache.size > 500) {
      for (const [key, entry] of shieldCache) if (entry.expiresAt <= Date.now()) shieldCache.delete(key);
      if (shieldCache.size > 500) shieldCache.delete(shieldCache.keys().next().value);
    }
    res.set("X-CDEX-Cache", "MISS");
    return res.json(value);
  } catch (error) {
    console.error("[CDEX Shield provider error]", chain, error.message);
    return res.status(502).json({ error: "Unable to retrieve an automated security report right now." });
  }
});

const GECKO_ONCHAIN_API = "https://api.coingecko.com/api/v3/onchain";
const CHART_TIMEFRAMES = Object.freeze({
  "1m": { timeframe: "minute", aggregate: 1, limit: 300 },
  "5m": { timeframe: "minute", aggregate: 5, limit: 300 },
  "15m": { timeframe: "minute", aggregate: 15, limit: 300 },
  "1h": { timeframe: "hour", aggregate: 1, limit: 300 },
  "4h": { timeframe: "hour", aggregate: 4, limit: 300 },
  "1d": { timeframe: "day", aggregate: 1, limit: 300 },
  "1w": { timeframe: "day", aggregate: 1, limit: 1000, group: "week" },
  "1M": { timeframe: "day", aggregate: 1, limit: 1000, group: "month" }
});
const chartCache = new Map();
const chartLimiter = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false });

function aggregateChartCandles(rows, grouping) {
  const buckets = new Map();
  for (const row of rows) {
    const date = new Date(Number(row[0]) * 1000);
    if (grouping === "week") {
      const daysSinceMonday = (date.getUTCDay() + 6) % 7;
      date.setUTCDate(date.getUTCDate() - daysSinceMonday);
      date.setUTCHours(0, 0, 0, 0);
    } else {
      date.setUTCDate(1);
      date.setUTCHours(0, 0, 0, 0);
    }
    const timestamp = Math.floor(date.getTime() / 1000);
    const existing = buckets.get(timestamp);
    if (!existing) {
      buckets.set(timestamp, [timestamp, Number(row[1]), Number(row[2]), Number(row[3]), Number(row[4]), Number(row[5])]);
    } else {
      existing[2] = Math.max(existing[2], Number(row[2]));
      existing[3] = Math.min(existing[3], Number(row[3]));
      existing[4] = Number(row[4]);
      existing[5] += Number(row[5]);
    }
  }
  return [...buckets.values()].sort((a, b) => a[0] - b[0]);
}

app.get("/api/pairs/:chain/:address/ohlcv", chartLimiter, async (req, res) => {
  const chain = String(req.params.chain || "").toLowerCase();
  const address = String(req.params.address || "").trim();
  const timeframe = String(req.query.timeframe || "1h");
  const config = CHART_TIMEFRAMES[timeframe];
  const network = NETWORKS.find(item => item.id === chain);
  if (!network) return res.status(400).json({ error: "Unsupported network" });
  if (!address || address.length > 128) return res.status(400).json({ error: "Invalid pool address" });
  if (!config) return res.status(400).json({ error: "Unsupported chart timeframe" });
  if (!process.env.COINGECKO_API_KEY) return res.status(503).json({ error: "Market data provider is not configured" });

  const cacheKey = chain + ":" + address.toLowerCase() + ":" + timeframe;
  const cached = chartCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return res.json(cached.value);

  try {
    const query = new URLSearchParams({
      aggregate: String(config.aggregate),
      limit: String(config.limit),
      currency: "usd",
      token: "base"
    });
    const url = `${GECKO_ONCHAIN_API}/networks/${encodeURIComponent(network.geckoId)}/pools/${encodeURIComponent(address)}/ohlcv/${config.timeframe}?${query}`;
    const requestCandles = async token => {
      query.set("token", token);
      const response = await marketFetch(url.replace(/([?&])token=[^&]*/, "$1token=" + token), {
        headers: { "x-cg-demo-api-key": process.env.COINGECKO_API_KEY, accept: "application/json" },
        signal: AbortSignal.timeout(15000)
      });
      const body = await response.json().catch(() => ({}));
      return { response, body };
    };
    let result = await requestCandles("base");
    if (!result.response.ok || !Array.isArray(result.body?.data?.attributes?.ohlcv_list) || result.body.data.attributes.ohlcv_list.length === 0) {
      const quoteResult = await requestCandles("quote");
      if (quoteResult.response.ok && Array.isArray(quoteResult.body?.data?.attributes?.ohlcv_list) && quoteResult.body.data.attributes.ohlcv_list.length > 0) result = quoteResult;
      else if (!result.response.ok && !quoteResult.response.ok) {
        const status = result.response.status === 429 || quoteResult.response.status === 429 ? 429 : 502;
        const baseDetail = result.body?.errors?.[0]?.detail || result.body?.errors?.[0]?.title || result.body?.error || null;
        const quoteDetail = quoteResult.body?.errors?.[0]?.detail || quoteResult.body?.errors?.[0]?.title || quoteResult.body?.error || null;
        console.error("[CDEX OHLCV provider failure]", { chain, address, timeframe, baseStatus: result.response.status, quoteStatus: quoteResult.response.status });
        return res.status(status).json({ error: "The market data provider rejected both pool candle queries.", provider_status: result.response.status, quote_provider_status: quoteResult.response.status, provider_message: baseDetail || quoteDetail });
      }
    }
    const { response, body } = result;
    if (!response.ok) {
      const status = response.status === 404 ? 404 : response.status === 429 ? 429 : 502;
      return res.status(status).json({
        error: response.status === 404 ? "No chart data is available for this pool." : "Market chart provider request failed.",
        provider_status: response.status
      });
    }
    const raw = body?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(raw)) return res.status(502).json({ error: "Market chart provider returned an invalid response." });
    let candles = raw
      .filter(row => Array.isArray(row) && row.length >= 6 && row.slice(0, 6).every(value => Number.isFinite(Number(value))))
      .map(row => row.slice(0, 6).map(Number))
      .sort((a, b) => a[0] - b[0]);
    if (config.group) candles = aggregateChartCandles(candles, config.group);
    const value = {
      chain,
      address,
      timeframe,
      provider: "GeckoTerminal",
      history_limit: "Recent six months on CoinGecko Demo",
      candles
    };
    chartCache.set(cacheKey, { value, expiresAt: Date.now() + 60 * 1000 });
    if (chartCache.size > 500) {
      for (const [key, entry] of chartCache) if (entry.expiresAt <= Date.now()) chartCache.delete(key);
      if (chartCache.size > 500) chartCache.delete(chartCache.keys().next().value);
    }
    res.json(value);
  } catch (error) {
    res.status(502).json({ error: "Unable to load market chart data." });
  }
});

const tradeCache = new Map();
const tradeRequests = new Map();
const tradeLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

app.get("/api/pairs/:chain/:address/trades", tradeLimiter, async (req, res) => {
  const chain = String(req.params.chain || "").toLowerCase();
  const address = String(req.params.address || "").trim();
  const network = NETWORKS.find(item => item.id === chain);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  if (!network) return res.status(400).json({ error: "Unsupported network" });
  if (!address || address.length > 128) return res.status(400).json({ error: "Invalid pool address" });
  if (!process.env.COINGECKO_API_KEY) {
    return res.status(503).json({ error: "Authenticated market data provider is not configured" });
  }

  const cacheKey = chain + ":" + address;
  const cached = tradeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.set("X-CDEX-Cache", "HIT");
    return res.json({ ...cached.value, trades: cached.value.trades.slice(0, limit) });
  }

  // Coalesce concurrent requests for the same pool so a busy details page
  // does not consume multiple provider calls for identical data.
  if (tradeRequests.has(cacheKey)) {
    try {
      const value = await tradeRequests.get(cacheKey);
      res.set("X-CDEX-Cache", "COALESCED");
      return res.json({ ...value, trades: value.trades.slice(0, limit) });
    } catch {
      return res.status(502).json({ error: "Unable to load on-chain trade data." });
    }
  }

  const requestPromise = (async () => {
    // Demo API access supports the default recent-trades response. Optional
    // per_page/trading_period parameters are plan-gated, so omit them here.
    const url = `${GECKO_ONCHAIN_API}/networks/${encodeURIComponent(network.geckoId)}/pools/${encodeURIComponent(address)}/trades`;
    const response = await marketFetch(url, {
      headers: {
        "x-cg-demo-api-key": process.env.COINGECKO_API_KEY,
        accept: "application/json"
      },
      signal: AbortSignal.timeout(15000)
    });
    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      const detail = body?.errors?.[0]?.detail || body?.errors?.[0]?.title ||
        body?.error || body?.status?.error_message || null;
      console.error("[CDEX trades provider failure]", {
        chain, providerStatus: response.status
      });
      const status = response.status === 404 ? 404 :
        response.status === 429 ? 429 : response.status === 401 || response.status === 403 ? 502 : 502;
      const message = response.status === 429
        ? "The authenticated market data provider is rate-limiting trade requests. Retry shortly."
        : response.status === 404
          ? "No trade data is available for this pool."
          : "The authenticated market data provider could not return pool trades.";
      const error = new Error(message);
      error.status = status;
      error.providerStatus = response.status;
      throw error;
    }

    const rawTrades = Array.isArray(body?.data) ? body.data : [];
    const trades = rawTrades.map(item => {
      const a = item?.attributes || {};
      const txHash = a.tx_hash || a.transaction_hash || a.txHash || null;
      const rawKind = String(a.kind || a.trade_type || "").toLowerCase();
      return {
        id: item.id || txHash || String(a.block_number || ""),
        kind: rawKind === "buy" || rawKind === "sell" ? rawKind : "swap",
        timestamp: a.block_timestamp || a.timestamp || null,
        wallet: a.tx_from_address || a.from_address || null,
        tx_hash: txHash,
        from_token_amount: a.from_token_amount ?? a.amount_in ?? null,
        to_token_amount: a.to_token_amount ?? a.amount_out ?? null,
        volume_usd: a.volume_in_usd ?? a.volume_usd ?? null,
        price_from_usd: a.price_from_in_usd ?? a.price_usd ?? null,
        price_to_usd: a.price_to_in_usd ?? null,
        anomalous: Boolean(a.is_anomalous)
      };
    }).filter(t => t.tx_hash);

    const value = { chain, address, provider: "CoinGecko On-Chain API", trades };
    // Cache empty results too: pools with no recent trades should not repeatedly
    // hit the provider on every page refresh.
    tradeCache.set(cacheKey, { value, expiresAt: Date.now() + 60 * 1000 });
    if (tradeCache.size > 500) {
      for (const [key, entry] of tradeCache) {
        if (entry.expiresAt <= Date.now()) tradeCache.delete(key);
      }
      if (tradeCache.size > 500) tradeCache.delete(tradeCache.keys().next().value);
    }
    return value;
  })();

  tradeRequests.set(cacheKey, requestPromise);
  try {
    const value = await requestPromise;
    res.set("X-CDEX-Cache", "MISS");
    return res.json({ ...value, trades: value.trades.slice(0, limit) });
  } catch (error) {
    return res.status(error.status || 502).json({
      error: error.message || "Unable to load on-chain trade data.",
      ...(error.providerStatus ? { provider_status: error.providerStatus } : {})
    });
  } finally {
    tradeRequests.delete(cacheKey);
  }
});


const personalDataLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });

app.get("/api/user/watchlist", personalDataLimiter, requireWalletSession, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT w.id, w.chain, w.pair_address, w.created_at,
              p.token0_symbol, p.token1_symbol, p.price_usd, p.price_change_24h,
              p.liquidity_usd, p.volume_24h_usd
       FROM user_watchlist w
       LEFT JOIN pairs p ON p.chain=w.chain AND lower(p.pair_address)=lower(w.pair_address)
       WHERE lower(w.wallet_address)=lower($1)
       ORDER BY w.created_at DESC`,
      [req.walletSession.wallet_address]
    );
    res.json(result.rows);
  } catch { res.status(500).json({ error: "Unable to load your watchlist" }); }
});

app.post("/api/user/watchlist", personalDataLimiter, requireWalletSession, async (req, res) => {
  try {
    const chain=String(req.body?.chain||"").toLowerCase();
    const pairAddress=String(req.body?.pair_address||"").trim();
    if (!NETWORKS.some(n=>n.id===chain) || !pairAddress || pairAddress.length>128)
      return res.status(400).json({ error: "A supported network and valid pair address are required" });
    const pair=await pool.query("SELECT 1 FROM pairs WHERE chain=$1 AND lower(pair_address)=lower($2) LIMIT 1",[chain,pairAddress]);
    if (!pair.rows.length) return res.status(404).json({ error: "Market pair not found" });
    const result=await pool.query(
      `INSERT INTO user_watchlist (wallet_address,chain,pair_address)
       VALUES ($1,$2,$3) ON CONFLICT DO NOTHING
       RETURNING id,chain,pair_address,created_at`,
      [req.walletSession.wallet_address,chain,pairAddress]
    );
    res.status(201).json(result.rows[0] || { saved:true, already_exists:true, chain, pair_address:pairAddress });
  } catch { res.status(500).json({ error: "Unable to save this market to your watchlist" }); }
});

app.delete("/api/user/watchlist/:id", personalDataLimiter, requireWalletSession, async (req, res) => {
  try {
    const id=Number(req.params.id);
    if (!Number.isSafeInteger(id)||id<1) return res.status(400).json({error:"Invalid watchlist item"});
    const result=await pool.query("DELETE FROM user_watchlist WHERE id=$1 AND lower(wallet_address)=lower($2) RETURNING id",[id,req.walletSession.wallet_address]);
    if (!result.rows.length) return res.status(404).json({error:"Watchlist item not found"});
    res.json({deleted:true});
  } catch { res.status(500).json({error:"Unable to remove watchlist item"}); }
});

app.get("/api/user/alerts", personalDataLimiter, requireWalletSession, async (req,res)=>{
  try {
    const result=await pool.query(
      `SELECT a.id,a.chain,a.pair_address,a.condition,a.target_price,a.status,a.triggered_at,a.created_at,
              p.token0_symbol,p.token1_symbol,p.price_usd
       FROM price_alerts a LEFT JOIN pairs p
         ON p.chain=a.chain AND lower(p.pair_address)=lower(a.pair_address)
       WHERE lower(a.wallet_address)=lower($1)
       ORDER BY a.created_at DESC LIMIT 200`,
      [req.walletSession.wallet_address]
    );
    res.json(result.rows);
  } catch { res.status(500).json({error:"Unable to load your price alerts"}); }
});

app.post("/api/user/alerts", personalDataLimiter, requireWalletSession, async (req,res)=>{
  try {
    const chain=String(req.body?.chain||"").toLowerCase();
    const pairAddress=String(req.body?.pair_address||"").trim();
    const condition=String(req.body?.condition||"");
    const target=Number(req.body?.target_price);
    if (!NETWORKS.some(n=>n.id===chain)||!pairAddress||pairAddress.length>128||
        !["above","below"].includes(condition)||!Number.isFinite(target)||target<=0)
      return res.status(400).json({error:"Choose a valid market, above/below condition and positive target price"});
    const pair=await pool.query("SELECT 1 FROM pairs WHERE chain=$1 AND lower(pair_address)=lower($2) LIMIT 1",[chain,pairAddress]);
    if (!pair.rows.length) return res.status(404).json({error:"Market pair not found"});
    const count=await pool.query("SELECT count(*)::int AS n FROM price_alerts WHERE lower(wallet_address)=lower($1) AND status='active'",[req.walletSession.wallet_address]);
    if (count.rows[0].n>=100) return res.status(429).json({error:"You can have up to 100 active alerts"});
    const result=await pool.query(
      `INSERT INTO price_alerts (wallet_address,chain,pair_address,condition,target_price)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id,chain,pair_address,condition,target_price,status,created_at`,
      [req.walletSession.wallet_address,chain,pairAddress,condition,target]
    );
    res.status(201).json(result.rows[0]);
  } catch { res.status(500).json({error:"Unable to create your price alert"}); }
});

app.delete("/api/user/alerts/:id", personalDataLimiter, requireWalletSession, async (req,res)=>{
  try {
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:"Invalid alert"});
    const result=await pool.query(
      `UPDATE price_alerts SET status='cancelled'
       WHERE id=$1 AND lower(wallet_address)=lower($2) AND status='active' RETURNING id`,
      [id,req.walletSession.wallet_address]
    );
    if(!result.rows.length)return res.status(404).json({error:"Active alert not found"});
    res.json({cancelled:true});
  } catch { res.status(500).json({error:"Unable to cancel this alert"}); }
});

app.get("/api/user/notifications", personalDataLimiter, requireWalletSession, async(req,res)=>{
  try {
    const result=await pool.query(
      `SELECT id,alert_id,title,body,read_at,created_at FROM user_notifications
       WHERE lower(wallet_address)=lower($1) ORDER BY created_at DESC LIMIT 100`,
      [req.walletSession.wallet_address]
    );
    res.json(result.rows);
  } catch { res.status(500).json({error:"Unable to load notifications"}); }
});

app.post("/api/user/notifications/:id/read", personalDataLimiter, requireWalletSession, async(req,res)=>{
  try {
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:"Invalid notification"});
    const result=await pool.query(
      "UPDATE user_notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=$1 AND lower(wallet_address)=lower($2) RETURNING id",
      [id,req.walletSession.wallet_address]
    );
    if(!result.rows.length)return res.status(404).json({error:"Notification not found"});
    res.json({read:true});
  } catch { res.status(500).json({error:"Unable to mark notification as read"}); }
});

// Poll stored pair prices and create in-site notifications only. No email delivery is configured.
let alertCheckRunning=false;
async function checkPriceAlerts(){
  if(alertCheckRunning||!pool)return;
  alertCheckRunning=true;
  try {
    const result=await pool.query(
      `SELECT a.id,a.wallet_address,a.chain,a.pair_address,a.condition,a.target_price,p.price_usd,
              p.token0_symbol,p.token1_symbol
       FROM price_alerts a JOIN pairs p
         ON p.chain=a.chain AND lower(p.pair_address)=lower(a.pair_address)
       WHERE a.status='active' AND p.price_usd IS NOT NULL
       ORDER BY a.id LIMIT 1000`
    );
    for(const a of result.rows){
      const price=Number(a.price_usd),target=Number(a.target_price);
      const crossed=a.condition==="above"?price>=target:price<=target;
      if(!Number.isFinite(price)||!crossed)continue;
      const client=await pool.connect();
      try{
        await client.query("BEGIN");
        const updated=await client.query(
          "UPDATE price_alerts SET status='triggered',triggered_at=NOW() WHERE id=$1 AND status='active' RETURNING id",
          [a.id]
        );
        if(updated.rows.length){
          const symbol=[a.token0_symbol,a.token1_symbol].filter(Boolean).join("/");
          await client.query(
            "INSERT INTO user_notifications (wallet_address,alert_id,title,body) VALUES ($1,$2,$3,$4)",
            [a.wallet_address,a.id,"Price alert triggered",symbol+" reached $"+price+" ("+a.condition+" $"+target+")."]
          );
        }
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
    }
  }catch(error){console.error("[CDEX price alerts]",error.message);}
  finally{alertCheckRunning=false;}
}

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "healthy", database: "connected" });
  } catch (error) {
    res.status(500).json({ status: "unhealthy", error: error.message });
  }
});

// Pair details: pairAddress takes precedence; otherwise resolve by pool or token address.
app.get("/api/pairs/:chain/:address", async (req, res) => {
  try {
    const chain = String(req.params.chain || "").toLowerCase();
    const address = String(req.query.pairAddress || req.params.address || "").trim();
    if (!NETWORKS.some(item => item.id === chain)) {
      return res.status(400).json({ error: "Unsupported network" });
    }
    if (!address) return res.status(400).json({ error: "Pair or token address is required" });

    const result = await pool.query(
      `SELECT * FROM pairs
       WHERE chain = $1 AND (
         LOWER(pair_address) = LOWER($2) OR
         LOWER(token0_address) = LOWER($2) OR
         LOWER(token1_address) = LOWER($2)
       )
       ORDER BY CASE WHEN LOWER(pair_address) = LOWER($2) THEN 0 ELSE 1 END,
                first_seen DESC
       LIMIT 1`,
      [chain, address]
    );
    if (!result.rows.length) return res.status(404).json({ error: "Pair not found" });
    res.json(refreshTracker.freshness(result.rows[0]));
  } catch (error) {
    res.status(500).json({ error: error.message });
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

    res.json(result.rows.map(row => refreshTracker.freshness(row)));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/pairs/all", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM pairs ORDER BY first_seen DESC LIMIT 5000"
    );
    res.json(result.rows.map(row => refreshTracker.freshness(row)));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, "0.0.0.0", async () => {
  console.log("CDEX API listening on port " + PORT);

  try {
    await initializeDatabase();
    await initializeCommerceDatabase();
    console.log("CDEX database is ready");
    startAutomaticPaymentMonitor();
    console.log("CDEX automatic payment monitor started (when CDEX_PAYMENTS_ENABLED=true)");
    startScanner();
    console.log("CDEX 20-network target scanner started; provider-supported networks only");
    checkPriceAlerts();
    setInterval(checkPriceAlerts, 15000).unref?.();
    console.log("CDEX in-site price alert monitor started");
  } catch (error) {
    console.error("Startup error:", error.message);
  }
});
