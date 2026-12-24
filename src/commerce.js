import crypto from "node:crypto";
import { JsonRpcProvider, getAddress } from "ethers";
import { Connection } from "@solana/web3.js";
import bs58 from "bs58";
import { pool } from "./db.js";
import { requireWalletSession, findSolanaUsdtTransfer, findEvmUsdtTransfer, verifyChainPayment, isWithinInvoiceWindow, isCommunityMembershipActive } from "./payments.js";
import { PAYMENT_CHAINS, matchesPaymentConfig } from "./payment-config.js";

const COMMERCE_PAYMENT_TOLERANCE_USD = "0.05";
import rateLimit from "express-rate-limit";

const orderLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const verifyLimiter = rateLimit({ windowMs: 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false });
const EVM = new Set(["ethereum", "bsc", "polygon"]);

export const COMMERCE_PRODUCTS = Object.freeze({
  test_banner_10: { amount: 10, purpose: "test_only", label: "STAGING TEST ONLY · Scrolling banner · 10 USDT" },
  banner_standard_1d: { amount: 99, purpose: "advertising", label: "Scrolling banner · 24 hours" },
  banner_standard_3d: { amount: 199, purpose: "advertising", label: "Scrolling banner · 3 days" },
  banner_premium_15d: { amount: 599, purpose: "advertising", label: "Premium scrolling banner · 15 days" },
  front_featured_1d: { amount: 199, purpose: "featured_token", label: "Front Display · 1 day" },
  front_featured_3d: { amount: 399, purpose: "featured_token", label: "Front Display · 3 days" },
  front_featured_7d: { amount: 799, purpose: "featured_token", label: "Front Display · 7 days" },
  lifetime_featured: { amount: 5999, purpose: "featured_token", label: "Lifetime Featured · top of Extended List" },
  extended_featured_1d: { amount: 49, purpose: "featured_token", label: "Extended List · 1 day" },
  extended_featured_3d: { amount: 99, purpose: "featured_token", label: "Extended List · 3 days" },
  extended_featured_7d: { amount: 199, purpose: "featured_token", label: "Extended List · 7 days" },
  booster_1d: { amount: 20, purpose: "token_booster", label: "Token Booster · 24 hours" },
  booster_3d: { amount: 50, purpose: "token_booster", label: "Token Booster · 3 days" },
  booster_7d: { amount: 100, purpose: "token_booster", label: "Token Booster · 7 days" },
  booster_30d: { amount: 250, purpose: "token_booster", label: "Token Booster · 30 days" },
  premium_info_1: { amount: 299, purpose: "premium_information", label: "Premium Token Information · 1 token" },
  premium_info_2: { amount: 499, purpose: "premium_information", label: "Premium Token Information · 2 tokens" },
  premium_info_3: { amount: 699, purpose: "premium_information", label: "Premium Token Information · 3 tokens" }
});

const isUrl = value => {
  if (!value) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
};
const clean = (value, max = 500) => String(value ?? "").trim().slice(0, max);

export function approvalGuardError(order, decision) {
  return decision === "approved" && order?.payment_status !== "paid"
    ? "Only paid orders can be approved"
    : null;
}

function adminOnly(req, res, next) {
  const expected = process.env.CDEX_ADMIN_TOKEN;
  if (!expected) return res.status(503).json({ error: "Admin access is not configured" });
  const supplied = String(req.headers.authorization || "");
  const a = Buffer.from(supplied), b = Buffer.from("Bearer " + expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Admin authentication required" });
  }
  req.adminActor = "configured-admin";
  next();
}

export function atomicAmount(amount, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new Error("Invalid token precision");
  }
  const value = String(amount).trim();
  if (!/^\d+(?:\.\d+)?$/.test(value)) {
    throw new Error("Invalid payment amount");
  }
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) throw new Error("Unsupported payment precision");
  const scale = 10n ** BigInt(decimals);
  const atomic = BigInt(whole) * scale +
    BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (atomic <= 0n) throw new Error("Payment amount must be greater than zero");
  return atomic.toString();
}

async function verifyEvm(chain, txHash, invoice) {
  const cfg = PAYMENT_CHAINS[chain];
  if (!matchesPaymentConfig(chain, invoice)) throw new Error("Invoice token or receiver does not match the approved payment configuration");
  const rpc = cfg?.rpc();
  if (!rpc) throw new Error(`${chain} RPC endpoint is not configured`);
  const provider = new JsonRpcProvider(rpc);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== cfg.chainId) throw new Error("RPC network mismatch");
  const receipt = await provider.getTransactionReceipt(txHash);
  if (!receipt || receipt.status !== 1) throw new Error("Transaction is not confirmed successfully");
  const confirmations = (await provider.getBlockNumber()) - receipt.blockNumber + 1;
  if (confirmations < cfg.confirmations) throw new Error(`Waiting for confirmations (${confirmations}/${cfg.confirmations})`);
  const tx = await provider.getTransaction(txHash);
  const block = await provider.getBlock(receipt.blockNumber);
  if (!block || !isWithinInvoiceWindow(block.timestamp * 1000, invoice)) {
    throw new Error("Transaction is outside this invoice validity window");
  }
  if (!tx || getAddress(tx.from) !== getAddress(invoice.wallet_address)) {
    throw new Error("Transaction sender does not match the signed-in wallet");
  }
  const match = findEvmUsdtTransfer(
    receipt.logs, invoice, invoice.token_contract, invoice.receiver_address,
    BigInt(atomicAmount(COMMERCE_PAYMENT_TOLERANCE_USD, cfg.decimals))
  );
  if (!match) throw new Error("No exact stablecoin transfer to the CDEX wallet was found");
  return match;
}

async function verifySolana(txHash, invoice) {
  const cfg = PAYMENT_CHAINS.solana;
  const connection = new Connection(cfg.rpc(), "finalized");
  const tx = await connection.getParsedTransaction(txHash, { commitment: "finalized", maxSupportedTransactionVersion: 0 });
  if (!tx || !tx.meta || tx.meta.err) throw new Error("Solana transaction is not finalized successfully");
  if (!tx.blockTime || !isWithinInvoiceWindow(tx.blockTime * 1000, invoice)) {
    throw new Error("Transaction is outside this invoice validity window");
  }
  if (invoice.token_contract !== cfg.mint || invoice.receiver_address !== cfg.receiver) {
    throw new Error("Solana invoice token or receiver does not match the approved payment configuration");
  }
  const match = findSolanaUsdtTransfer(
    tx, invoice, BigInt(atomicAmount(COMMERCE_PAYMENT_TOLERANCE_USD, cfg.decimals))
  );
  if (!match) throw new Error("No exact finalized USDT SPL transfer from this wallet to CDEX was found");
  return match;
}

async function verifyTransfer(invoice, txHash) {
  if (EVM.has(invoice.chain)) {
    if (!/^0x[0-9a-f]{64}$/i.test(txHash)) throw new Error("Invalid transaction hash");
    return verifyEvm(invoice.chain, txHash, invoice);
  }
  if (invoice.chain === "solana") {
    try { if (bs58.decode(txHash).length !== 64) throw new Error("bad signature"); }
    catch { throw new Error("Invalid Solana transaction signature"); }
    return verifySolana(txHash, invoice);
  }
  if (invoice.chain === "tron") {
    const cfg = PAYMENT_CHAINS.tron;
    return verifyChainPayment(
      "tron", txHash, invoice,
      BigInt(atomicAmount(COMMERCE_PAYMENT_TOLERANCE_USD, cfg.decimals))
    );
  }
  throw new Error("Unsupported payment network");
}

function validateTokenRef(item) {
  const chain = clean(item?.chain, 40).toLowerCase();
  const address = clean(item?.address, 128);
  if (!/^[a-z0-9_-]{2,40}$/.test(chain) || !address) throw new Error("Each token needs a network and contract address");
  return { chain, address,
    token_name: clean(item?.token_name, 120),
    token_symbol: clean(item?.token_symbol, 20).toUpperCase(),
    project_name: clean(item?.project_name || item?.token_name, 120),
    project_description: clean(item?.project_description, 2000),
    website_url: clean(item?.website_url, 500),
    x_url: clean(item?.x_url, 500), telegram_url: clean(item?.telegram_url, 500),
    discord_url: clean(item?.discord_url, 500), instagram_url: clean(item?.instagram_url, 500),
    facebook_url: clean(item?.facebook_url, 500), youtube_url: clean(item?.youtube_url, 500),
    medium_url: clean(item?.medium_url, 500), github_url: clean(item?.github_url, 500),
    reddit_url: clean(item?.reddit_url, 500), tiktok_url: clean(item?.tiktok_url, 500),
    other_social_links: clean(item?.other_social_links, 1000),
    project_logo_url: clean(item?.project_logo_url, 1000),
    token_background_url: clean(item?.token_background_url, 1000)
  };
}


export function placementDuration(productCode) {
  if (productCode === "banner_standard_1d" || productCode === "booster_1d") return 1;
  if (productCode === "banner_standard_3d" || productCode === "booster_3d") return 3;
  if (productCode === "banner_premium_15d") return 15;
  if (/^(front|extended)_featured_.*_1d$/.test(productCode)) return 1;
  if (/^(front|extended)_featured_.*_3d$/.test(productCode)) return 3;
  if (/^(front|extended)_featured_.*_7d$/.test(productCode)) return 7;
  if (productCode === "booster_7d") return 7;
  if (productCode === "booster_30d") return 30;
  return null;
}

export async function activateOrderPlacements(client, order) {
  // Test purchases must never create public placements, even after admin review.
  if (order.product_code === "test_banner_10" || order.details?.test_only === true) return;
  const details = order.details || {};
  const code = order.product_code;
  const duration = placementDuration(code);
  const endsAt = duration ? new Date(Date.now() + duration * 86400000) : null;
  const publicPayload = {
    project_name: details.project_name || "",
    token_name: details.token_name || "",
    token_symbol: details.token_symbol || "",
    ad_text: details.ad_text || "",
    project_description: details.project_description || "",
    website_url: details.website_url || "",
    destination_url: details.destination_url || "",
    x_url: details.x_url || "",
    telegram_url: details.telegram_url || "",
    discord_url: details.discord_url || "",
    instagram_url: details.instagram_url || "",
    facebook_url: details.facebook_url || "",
    youtube_url: details.youtube_url || "",
    medium_url: details.medium_url || "",
    github_url: details.github_url || "",
    reddit_url: details.reddit_url || "",
    tiktok_url: details.tiktok_url || "",
    other_links: details.other_social_links || details.other_links || "",
    artwork_url: details.artwork_url || ""
  };
  const tokenPayloadFor = ref => ({
    ...publicPayload,
    project_name: ref?.project_name || ref?.token_name || publicPayload.project_name,
    token_name: ref?.token_name || publicPayload.token_name,
    token_symbol: ref?.token_symbol || publicPayload.token_symbol,
    project_description: ref?.project_description || publicPayload.project_description,
    website_url: ref?.website_url || publicPayload.website_url,
    x_url: ref?.x_url || publicPayload.x_url, telegram_url: ref?.telegram_url || publicPayload.telegram_url,
    discord_url: ref?.discord_url || publicPayload.discord_url, instagram_url: ref?.instagram_url || "",
    facebook_url: ref?.facebook_url || "", youtube_url: ref?.youtube_url || "",
    medium_url: ref?.medium_url || "", github_url: ref?.github_url || "",
    reddit_url: ref?.reddit_url || "", tiktok_url: ref?.tiktok_url || "",
    other_links: ref?.other_social_links || publicPayload.other_links,
    project_logo_url: ref?.project_logo_url || "", logo_url: ref?.project_logo_url || "",
    token_background_url: ref?.token_background_url || ""
  });
  const insert = async (type, ref = null, payload = publicPayload) => {
    await client.query(
      "INSERT INTO commerce_placements " +
      "(id, order_id, placement_type, chain, token_address, payload, starts_at, ends_at, status) " +
      "VALUES ($1,$2,$3,$4,$5,$6::jsonb,NOW(),$7,'active')",
      [crypto.randomUUID(), order.id, type, ref?.chain || null, ref?.address || null,
        JSON.stringify(payload), endsAt]
    );
  };
  if (code.startsWith("banner_standard_")) return insert("banner");
  if (code === "banner_premium_15d") return insert("premium_banner");
  if (code === "lifetime_featured") {
    const ref = (details.tokens || [])[0];
    if (!ref) throw new Error("Lifetime Featured order is missing its token reference");
    publicPayload.placement_tier = "lifetime";
    publicPayload.slot_number = 0;
    return insert("extended_featured", ref, tokenPayloadFor(ref));
  }
  if (code.startsWith("front_featured_") || code.startsWith("extended_featured_")) {
    const ref = (details.tokens || [])[0];
    if (!ref) throw new Error("Featured Token order is missing its token reference");
    const tier = code.startsWith("front_featured_") ? "front" : "extended";
    const capacity = tier === "front" ? 14 : Number.POSITIVE_INFINITY;
    await client.query("SELECT pg_advisory_xact_lock(hashtext('cdex-featured-' || $1))", [tier]);
    const placementType = tier === "front" ? "front_featured" : "extended_featured";
    const occupied = await client.query(
      "SELECT (payload->>'slot_number')::int AS slot_number FROM commerce_placements " +
      "WHERE placement_type=$1 AND status='active' AND starts_at <= NOW() " +
      "AND (ends_at IS NULL OR ends_at > NOW())",
      [placementType]
    );
    const used = new Set(occupied.rows.map(row => Number(row.slot_number)).filter(Number.isInteger));
    let slot = 1;
    while (used.has(slot) && slot <= capacity) slot++;
    if (slot > capacity) throw new Error(tier === "front"
      ? "All 14 Front Display positions are currently occupied"
      : "Extended List has unlimited positions");
    publicPayload.placement_tier = tier;
    publicPayload.slot_number = slot;
    return insert(placementType, ref, tokenPayloadFor(ref));
  }
  if (code.startsWith("booster_")) {
    const ref = (details.tokens || [])[0];
    if (!ref) throw new Error("Approved Booster order is missing its token reference");
    return insert("token_booster", ref);
  }
  if (code.startsWith("premium_info_")) {
    const refs = details.tokens || [];
    if (!refs.length) throw new Error("Approved Premium order is missing token references");
    for (const ref of refs) {
      const tokenPayload = {
        ...publicPayload,
        project_name: ref.project_name || ref.token_name || publicPayload.project_name,
        token_name: ref.token_name || publicPayload.token_name,
        token_symbol: ref.token_symbol || publicPayload.token_symbol,
        project_description: ref.project_description || "",
        website_url: ref.website_url || "",
        x_url: ref.x_url || "", telegram_url: ref.telegram_url || "",
        discord_url: ref.discord_url || "", instagram_url: ref.instagram_url || "",
        facebook_url: ref.facebook_url || "", youtube_url: ref.youtube_url || "",
        medium_url: ref.medium_url || "", github_url: ref.github_url || "",
        reddit_url: ref.reddit_url || "", tiktok_url: ref.tiktok_url || "",
        other_links: ref.other_social_links || "",
        project_logo_url: ref.project_logo_url || "",
        logo_url: ref.project_logo_url || "",
        token_background_url: ref.token_background_url || ""
      };
      await insert("premium_information", ref, tokenPayload);
    }
  }
}

export function registerCommerceRoutes(app) {
  // Public, read-only banner availability check. Does not create orders or invoices.
  app.get("/api/commerce/banner-capacity", async (req, res) => {
    try {
      await pool.query("UPDATE banner_waitlist SET status='expired', updated_at=NOW() WHERE status='offered' AND offer_expires_at <= NOW()");
      const result = await pool.query(`
        SELECT COUNT(DISTINCT slot.order_id)::int AS occupied FROM (
          SELECT p.order_id FROM commerce_placements p
          WHERE p.placement_type IN ('banner','premium_banner') AND p.status='active'
            AND p.starts_at <= NOW() AND (p.ends_at IS NULL OR p.ends_at > NOW())
          UNION
          SELECT o.id AS order_id FROM commerce_orders o
          WHERE o.product_code IN ('banner_standard_1d','banner_standard_3d','banner_premium_15d')
            AND o.payment_status='paid' AND o.review_status='pending'
          UNION
          SELECT i.commerce_order_id AS order_id FROM payment_invoices i
          JOIN commerce_orders o ON o.id=i.commerce_order_id
          WHERE o.product_code IN ('banner_standard_1d','banner_standard_3d','banner_premium_15d')
            AND o.payment_status='unpaid' AND i.status='pending' AND i.expires_at > NOW()
          UNION
          SELECT w.id AS order_id FROM banner_waitlist w
          WHERE w.status='offered' AND w.offer_expires_at > NOW()
        ) slot
      `);
      const occupied = Number(result.rows[0]?.occupied || 0);
      res.set("Cache-Control", "no-store");
      res.json({ capacity: 3, occupied, full: occupied >= 3 });
    } catch {
      res.status(500).json({ error: "Unable to check banner availability" });
    }
  });

  app.get("/api/promotions/featured-tokens", async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT chain, token_address, project_name, token_name, token_symbol, placement_tier, slot_number, starts_at, ends_at " +
        "FROM (SELECT DISTINCT ON (placement_type, lower(chain), lower(token_address)) chain, token_address, " +
        "payload->>'project_name' AS project_name, payload->>'token_name' AS token_name, payload->>'token_symbol' AS token_symbol, " +
        "payload->>'placement_tier' AS placement_tier, (payload->>'slot_number')::int AS slot_number, " +
        "placement_type, starts_at, ends_at FROM commerce_placements " +
        "WHERE placement_type IN ('lifetime_featured','front_featured','extended_featured') AND status='active' " +
        "AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW()) " +
        "AND chain IS NOT NULL AND token_address IS NOT NULL " +
        "ORDER BY placement_type, lower(chain), lower(token_address), starts_at DESC) AS active_featured " +
        "ORDER BY CASE placement_type WHEN 'front_featured' THEN 0 ELSE 1 END, CASE WHEN payload->>'placement_tier'='lifetime' THEN 0 ELSE 1 END, slot_number ASC"
      );
      res.json(result.rows);
    } catch { res.status(500).json({ error: "Unable to load featured tokens" }); }
  });

  app.get("/api/promotions/banner", async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT p.id, p.placement_type, p.payload, p.starts_at, p.ends_at FROM commerce_placements p " +
        "LEFT JOIN commerce_orders o ON o.id=p.order_id " +
        "WHERE p.placement_type IN ('banner','premium_banner') AND p.status='active' " +
        "AND p.starts_at <= NOW() AND (p.ends_at IS NULL OR p.ends_at > NOW()) " +
        "ORDER BY CASE WHEN p.placement_type='premium_banner' THEN 0 ELSE 1 END, p.starts_at DESC LIMIT 20"
      );
      res.json(result.rows);
    } catch { res.status(500).json({ error: "Unable to load active promotions" }); }
  });

  app.get("/api/promotions/boosted", async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT chain, token_address, payload, starts_at, ends_at FROM commerce_placements " +
        "WHERE placement_type='token_booster' AND status='active' " +
        "AND starts_at <= NOW() AND ends_at > NOW() ORDER BY starts_at DESC LIMIT 100"
      );
      res.json(result.rows);
    } catch { res.status(500).json({ error: "Unable to load boosted tokens" }); }
  });

  app.get("/api/tokens/:chain/:address/boost-status", async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT ends_at FROM commerce_placements " +
        "WHERE placement_type='token_booster' AND status='active' " +
        "AND lower(chain)=lower($1) AND lower(token_address)=lower($2) " +
        "AND starts_at <= NOW() AND ends_at > NOW() ORDER BY ends_at DESC LIMIT 1",
        [String(req.params.chain).toLowerCase(), req.params.address]
      );
      res.json({ boosted: result.rows.length > 0, ends_at: result.rows[0]?.ends_at || null });
    } catch { res.status(500).json({ error: "Unable to load Booster status" }); }
  });

  app.get("/api/tokens/:chain/:address/premium-profile", async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT chain, token_address, payload, starts_at FROM commerce_placements " +
        "WHERE placement_type='premium_information' AND status='active' " +
        "AND lower(chain)=lower($1) AND lower(token_address)=lower($2) " +
        "AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW()) " +
        "ORDER BY starts_at DESC LIMIT 1",
        [String(req.params.chain).toLowerCase(), req.params.address]
      );
      res.json({ profile: result.rows[0] || null });
    } catch { res.status(500).json({ error: "Unable to load approved project profile" }); }
  });

  app.get("/api/commerce/featured-capacity", async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT placement_type, COUNT(DISTINCT (payload->>'slot_number'))::int AS occupied " +
        "FROM commerce_placements WHERE placement_type IN ('front_featured','extended_featured') " +
        "AND status='active' AND starts_at<=NOW() AND (ends_at IS NULL OR ends_at>NOW()) GROUP BY placement_type"
      );
      const counts = Object.fromEntries(result.rows.map(row => [row.placement_type, Number(row.occupied || 0)]));
      const front = counts.front_featured || 0;
      const extended = counts.extended_featured || 0;
      res.set("Cache-Control", "no-store");
      res.json({
        front: { capacity: 14, occupied: front, available: Math.max(0,14-front), full: front >= 14 },
        extended: { capacity: null, occupied: extended, available: null, full: false },
        checked_at: new Date().toISOString()
      });
    } catch {
      res.status(500).json({ error: "Unable to check Featured Token availability" });
    }
  });

  app.post("/api/commerce/banner-waitlist", orderLimiter, async (req, res) => {
    try {
      const email = clean(req.body?.contact_email, 254).toLowerCase();
      const projectName = clean(req.body?.project_name, 120);
      const tokenSymbol = clean(req.body?.token_symbol, 20).toUpperCase();
      const productCode = clean(req.body?.product_code, 50);
      const featuredCodes = ["front_featured_1d","front_featured_3d","front_featured_7d","extended_featured_1d","extended_featured_3d","extended_featured_7d"];
      if (!email || !email.includes("@") || !projectName || (featuredCodes.includes(productCode) && !tokenSymbol)) {
        return res.status(400).json({ error: "Project name, token symbol and valid contact email are required" });
      }
      if (!["banner_standard_1d","banner_standard_3d","banner_premium_15d",...featuredCodes].includes(productCode)) {
        return res.status(400).json({ error: "Choose a valid advertising package" });
      }
      if (featuredCodes.includes(productCode)) {
        const tier = productCode.startsWith("front_") ? "front_featured" : "extended_featured";
        const limit = tier === "front_featured" ? 14 : 16;
        const active = await pool.query(
          "SELECT COUNT(DISTINCT (payload->>'slot_number'))::int AS occupied FROM commerce_placements " +
          "WHERE placement_type=$1 AND status='active' AND starts_at<=NOW() AND (ends_at IS NULL OR ends_at>NOW())",
          [tier]
        );
        if (Number(active.rows[0]?.occupied || 0) < limit) {
          return res.status(409).json({ error: "A position is currently available. Please use the paid order form instead of joining the waiting list.", available: true });
        }
      }
      const existing = await pool.query(
        "SELECT id, status, created_at FROM banner_waitlist WHERE lower(contact_email)=lower($1) AND upper(token_symbol)=upper($2) AND product_code=$3 AND status IN ('waiting','offered') ORDER BY created_at ASC LIMIT 1",
        [email, tokenSymbol, productCode]
      );
      if (existing.rows.length) {
        return res.json({ waitlist: existing.rows[0], already_joined: true });
      }
      const id = crypto.randomUUID();
      const created = await pool.query(
        "INSERT INTO banner_waitlist (id,contact_email,project_name,token_symbol,product_code) VALUES ($1,$2,$3,$4,$5) RETURNING id,status,created_at",
        [id, email, projectName, tokenSymbol, productCode]
      );
      const position = await pool.query(
        "SELECT COUNT(*)::int AS position FROM banner_waitlist WHERE status='waiting' AND created_at <= $1",
        [created.rows[0].created_at]
      );
      res.status(201).json({ waitlist: created.rows[0], position: position.rows[0]?.position || 1, payment_required: false });
    } catch {
      res.status(500).json({ error: "Unable to join the banner waiting list" });
    }
  });

  app.get("/api/admin/commerce/banner-waitlist", adminOnly, async (req, res) => {
    try {
      await pool.query("UPDATE banner_waitlist SET status='expired', updated_at=NOW() WHERE status='offered' AND offer_expires_at <= NOW()");
      const result = await pool.query(
        "SELECT id, contact_email, project_name, token_symbol, product_code, status, offered_at, offer_expires_at, created_at FROM banner_waitlist WHERE status IN ('waiting','offered') ORDER BY CASE WHEN status='offered' THEN 0 ELSE 1 END, created_at ASC LIMIT 200"
      );
      res.json({ entries: result.rows });
    } catch {
      res.status(500).json({ error: "Unable to load banner waiting list" });
    }
  });

  app.post("/api/admin/commerce/banner-waitlist/offer-next", adminOnly, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('cdex-banner-capacity-v1'))");
      await client.query("UPDATE banner_waitlist SET status='expired', updated_at=NOW() WHERE status='offered' AND offer_expires_at <= NOW()");
      const occupied = await client.query(
        `SELECT COUNT(DISTINCT slot.order_id)::int AS occupied FROM (
          SELECT p.order_id FROM commerce_placements p
          WHERE p.placement_type IN ('banner','premium_banner') AND p.status='active'
            AND p.starts_at <= NOW() AND (p.ends_at IS NULL OR p.ends_at > NOW())
          UNION
          SELECT o.id AS order_id FROM commerce_orders o
          WHERE o.product_code IN ('banner_standard_1d','banner_standard_3d','banner_premium_15d')
            AND o.payment_status='paid' AND o.review_status='pending'
          UNION
          SELECT i.commerce_order_id AS order_id FROM payment_invoices i
          JOIN commerce_orders o ON o.id=i.commerce_order_id
          WHERE o.product_code IN ('banner_standard_1d','banner_standard_3d','banner_premium_15d')
            AND o.payment_status='unpaid' AND i.status='pending' AND i.expires_at > NOW()
          UNION
          SELECT w.id AS order_id FROM banner_waitlist w
          WHERE w.status='offered' AND w.offer_expires_at > NOW()
        ) slot`
      );
      if (Number(occupied.rows[0]?.occupied || 0) >= 3) {
        await client.query("COMMIT");
        return res.status(409).json({ error: "All 3 banner slots are occupied; no offer was issued.", occupied: Number(occupied.rows[0]?.occupied || 0) });
      }
      const next = await client.query(
        "SELECT id, contact_email, project_name, product_code FROM banner_waitlist WHERE status='waiting' ORDER BY created_at ASC, id ASC FOR UPDATE SKIP LOCKED LIMIT 1"
      );
      if (!next.rows.length) {
        await client.query("COMMIT");
        return res.status(404).json({ error: "There are no customers waiting for a banner slot." });
      }
      const offered = await client.query(
        "UPDATE banner_waitlist SET status='offered', offered_at=NOW(), offer_expires_at=NOW()+INTERVAL '2 hours', updated_at=NOW() WHERE id=$1 RETURNING id, contact_email, project_name, product_code, status, offered_at, offer_expires_at",
        [next.rows[0].id]
      );
      await client.query("COMMIT");
      res.json({ offer: offered.rows[0], message: "Two-hour offer created. Contact the customer using the email shown; the offer expires automatically." });
    } catch {
      await client.query("ROLLBACK");
      res.status(500).json({ error: "Unable to issue the next banner offer" });
    } finally { client.release(); }
  });

  app.post("/api/commerce/orders", orderLimiter, requireWalletSession, async (req, res) => {
    try {
      const productCode = clean(req.body?.product_code, 50);
      const product = COMMERCE_PRODUCTS[productCode];
      if (!product) return res.status(400).json({ error: "Unknown product or package" });
      if (productCode === "test_banner_10" && process.env.CDEX_TEST_BANNER_CHECKOUT_ENABLED !== "true") {
        return res.status(404).json({ error: "Staging banner test checkout is not enabled" });
      }
      const metadata = req.body?.details && typeof req.body.details === "object" ? req.body.details : {};
      const details = {
        ...(productCode === "test_banner_10" ? { test_only: true } : {}),
        project_name: clean(metadata.project_name, 120),
        contact_email: clean(metadata.contact_email, 254),
        token_name: clean(metadata.token_name, 120),
        token_chain: clean(metadata.token_chain, 40).toLowerCase(),
        token_address: clean(metadata.token_address, 128),
        ad_text: clean(metadata.ad_text, 500),
        project_description: clean(metadata.project_description, 2000),
        website_url: clean(metadata.website_url, 500),
        destination_url: clean(metadata.destination_url, 500),
        x_url: clean(metadata.x_url, 500),
        telegram_url: clean(metadata.telegram_url, 500),
        discord_url: clean(metadata.discord_url, 500),
        other_links: clean(metadata.other_links, 1000),
        artwork_url: clean(metadata.artwork_url, 1000),
        tokens: Array.isArray(metadata.tokens) ? metadata.tokens.slice(0, 3).map(validateTokenRef) : []
      };
      if (!details.project_name || !details.contact_email || !details.contact_email.includes("@")) {
        return res.status(400).json({ error: "Project name and valid contact email are required" });
      }
      for (const url of [details.website_url, details.destination_url, details.x_url, details.telegram_url, details.discord_url, details.artwork_url]) {
        if (!isUrl(url)) return res.status(400).json({ error: "Links must use HTTPS URLs" });
      }
      if (product.purpose === "advertising" && !details.ad_text) {
        return res.status(400).json({ error: "Advertising message is required" });
      }
      if (product.purpose === "token_booster" || product.purpose === "premium_information" || product.purpose === "featured_token") {
        const refs = product.purpose === "token_booster"
          ? [validateTokenRef({ chain: details.token_chain, address: details.token_address })]
          : details.tokens;
        const expectedCount = product.purpose === "token_booster" || product.purpose === "featured_token" ? 1 : Number(productCode.slice(-1));
        if (refs.length !== expectedCount) return res.status(400).json({ error: `This package requires exactly ${expectedCount} token(s)` });
        if (product.purpose !== "featured_token") {
          for (const ref of refs) {
            const approved = await pool.query(
              "SELECT 1 FROM approved_tokens WHERE chain=$1 AND lower(token_address)=lower($2) AND status='approved'",
              [ref.chain, ref.address]
            );
            if (!approved.rows.length) return res.status(403).json({ error: `Token ${ref.chain}:${ref.address} must be approved before purchase` });
          }
        }
        details.tokens = refs;
        for (const ref of refs) {
          const tokenUrls = ["website_url","x_url","telegram_url","discord_url","instagram_url","facebook_url","youtube_url","medium_url","github_url","reddit_url","tiktok_url","project_logo_url","token_background_url"];
          for (const field of tokenUrls) {
            if (!isUrl(ref[field])) return res.status(400).json({ error: `Token-specific ${field.replaceAll("_"," ")} must use an HTTPS URL` });
          }
        }
      }
      // The staging-only $10 test checkout is resumable: refreshing the page
      // must not create a second order for the same connected wallet/network.
      if (productCode === "test_banner_10") {
        const existingTestOrder = await pool.query(
          `SELECT id, product_code, product_label, amount_usd, payment_status, review_status, created_at
           FROM commerce_orders
           WHERE wallet_address=$1 AND wallet_chain=$2 AND product_code=$3 AND payment_status<>'paid'
           ORDER BY created_at DESC LIMIT 1`,
          [req.walletSession.wallet_address, req.walletSession.chain, productCode]
        );
        if (existingTestOrder.rows.length) {
          return res.json({ order: existingTestOrder.rows[0], payment_enabled: process.env.CDEX_PAYMENTS_ENABLED === "true", resumed: true });
        }
      }
      const id = crypto.randomUUID();
      const result = await pool.query(
        `INSERT INTO commerce_orders
         (id, wallet_address, wallet_chain, product_code, product_label, amount_usd, payment_status, review_status, details)
         VALUES ($1,$2,$3,$4,$5,$6,'unpaid','pending',$7::jsonb)
         RETURNING id, product_code, product_label, amount_usd, payment_status, review_status, created_at`,
        [id, req.walletSession.wallet_address, req.walletSession.chain, productCode, product.label, product.amount, JSON.stringify(details)]
      );
      res.status(201).json({ order: result.rows[0], payment_enabled: process.env.CDEX_PAYMENTS_ENABLED === "true" });
    } catch (error) {
      res.status(400).json({ error: error.message || "Unable to create order" });
    }
  });

  // Customer order history is scoped strictly to the authenticated wallet session.
  app.get("/api/commerce/orders", requireWalletSession, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT o.id, o.product_code, o.product_label, o.amount_usd,
                o.payment_status, o.review_status, o.created_at,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'invoice_id', i.id,
                      'chain', i.chain,
                      'token_symbol', i.token_symbol,
                      'amount_display', i.amount_display,
                      'status', i.status,
                      'tx_hash', i.tx_hash,
                      'created_at', i.created_at,
                      'expires_at', i.expires_at,
                      'paid_at', i.paid_at
                    ) ORDER BY i.created_at DESC
                  ) FILTER (WHERE i.id IS NOT NULL),
                  '[]'::json
                ) AS invoices
         FROM commerce_orders o
         LEFT JOIN payment_invoices i ON i.commerce_order_id=o.id
         WHERE o.wallet_address=$1 AND o.wallet_chain=$2
         GROUP BY o.id
         ORDER BY o.created_at DESC
         LIMIT 100`,
        [req.walletSession.wallet_address, req.walletSession.chain]
      );
      res.set("Cache-Control", "no-store");
      res.json({ orders: result.rows, wallet: req.walletSession.wallet_address, chain: req.walletSession.chain });
    } catch {
      res.status(500).json({ error: "Unable to load your orders and payments" });
    }
  });

  app.get("/api/commerce/orders/:id", requireWalletSession, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT id, product_code, product_label, amount_usd, payment_status, review_status, created_at
         FROM commerce_orders WHERE id=$1 AND wallet_address=$2 AND wallet_chain=$3`,
        [req.params.id, req.walletSession.wallet_address, req.walletSession.chain]
      );
      if (!result.rows.length) return res.status(404).json({ error: "Order not found" });
      res.json({ order: result.rows[0], payment_enabled: process.env.CDEX_PAYMENTS_ENABLED === "true" });
    } catch {
      res.status(500).json({ error: "Unable to load order" });
    }
  });

  app.post("/api/commerce/orders/:id/invoice", orderLimiter, requireWalletSession, async (req, res) => {
    try {
      const orderResult = await pool.query(
        "SELECT * FROM commerce_orders WHERE id=$1 AND wallet_address=$2 AND wallet_chain=$3",
        [req.params.id, req.walletSession.wallet_address, req.walletSession.chain]
      );
      if (!orderResult.rows.length) return res.status(404).json({ error: "Order not found" });
      const order = orderResult.rows[0];
      const testCheckoutEnabled = order.product_code === "test_banner_10" && process.env.CDEX_TEST_BANNER_CHECKOUT_ENABLED === "true";
      if (process.env.CDEX_PAYMENTS_ENABLED !== "true" && !testCheckoutEnabled) {
        return res.status(503).json({ error: "Checkout is temporarily disabled while payment verification is being tested" });
      }
      if (order.payment_status === "paid") return res.status(409).json({ error: "Order is already paid" });
      const cfg = PAYMENT_CHAINS[order.wallet_chain];
      if (!cfg) return res.status(400).json({ error: "Unsupported payment network" });
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Serialize banner slot reservations so two customers cannot claim the final slot.
        await client.query("SELECT pg_advisory_xact_lock(hashtext('cdex-banner-capacity-v1'))");
        const existing = await client.query(
          "SELECT id, amount_display, token_symbol, chain, token_contract, receiver_address, expires_at FROM payment_invoices WHERE commerce_order_id=$1 AND status='pending' AND (expires_at > NOW() OR tx_hash IS NOT NULL) ORDER BY created_at DESC LIMIT 1",
          [order.id]
        );
        if (existing.rows.length) {
          await client.query("COMMIT");
          return res.json({ invoice: existing.rows[0] });
        }
        const isBanner = order.product_code === "banner_standard_1d" ||
          order.product_code === "banner_standard_3d" || order.product_code === "banner_premium_15d";
        if (isBanner) {
          const capacity = await client.query(
            `SELECT COUNT(DISTINCT slot.order_id)::int AS occupied
             FROM (
               SELECT p.order_id
               FROM commerce_placements p
               WHERE p.placement_type IN ('banner','premium_banner')
                 AND p.status='active' AND p.starts_at <= NOW()
                 AND (p.ends_at IS NULL OR p.ends_at > NOW())
               UNION
               SELECT o.id AS order_id
               FROM commerce_orders o
               WHERE o.product_code IN ('banner_standard_1d','banner_standard_3d','banner_premium_15d')
                 AND o.payment_status='paid' AND o.review_status='pending'
               UNION
               SELECT i.commerce_order_id AS order_id
               FROM payment_invoices i
               JOIN commerce_orders o ON o.id=i.commerce_order_id
               WHERE o.product_code IN ('banner_standard_1d','banner_standard_3d','banner_premium_15d')
                 AND o.payment_status='unpaid' AND i.status='pending'
                 AND i.expires_at > NOW()
               UNION
               SELECT w.id AS order_id
               FROM banner_waitlist w
               WHERE w.status='offered' AND w.offer_expires_at > NOW()
             ) slot`
          );
          const occupied = Number(capacity.rows[0]?.occupied || 0);
          if (occupied >= 3) {
            await client.query("ROLLBACK");
            return res.status(409).json({
              error: "All 3 banner slots are currently reserved. Join the banner waiting list; no payment has been taken.",
              code: "BANNER_CAPACITY_FULL",
              capacity: 3,
              occupied
            });
          }
        }
        const id = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
        const atomic = atomicAmount(order.amount_usd, cfg.decimals);
        const token = cfg.token || cfg.mint;
        await client.query(
          `INSERT INTO payment_invoices
           (id, purpose, wallet_address, chain, token_contract, receiver_address, amount_atomic,
            amount_display, token_symbol, status, expires_at, commerce_order_id)
           VALUES ($1,'commerce_order',$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10)`,
          [id, order.wallet_address, order.wallet_chain, token, cfg.receiver, atomic, order.amount_usd, cfg.symbol, expiresAt, order.id]
        );
        await client.query("COMMIT");
        res.status(201).json({ invoice: { id, amount_display: order.amount_usd, token_symbol: cfg.symbol, chain: order.wallet_chain, token_contract: token, receiver_address: cfg.receiver, expires_at: expiresAt.toISOString() } });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      res.status(500).json({ error: "Unable to create payment invoice" });
    }
  });


  app.post("/api/commerce/orders/:id/verify", verifyLimiter, requireWalletSession, async (req, res) => {
    const txHash = clean(req.body?.tx_hash, 150);
    if (!txHash) return res.status(400).json({ error: "Transaction hash or signature is required" });
    try {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const found = await client.query(
          "SELECT i.*, o.product_code FROM payment_invoices i JOIN commerce_orders o ON o.id=i.commerce_order_id WHERE o.id=$1 AND o.wallet_address=$2 AND o.wallet_chain=$3 AND i.status='pending' AND (i.expires_at > NOW() OR i.tx_hash=$4 OR (i.chain IN ('ethereum','bsc','polygon','avalanche') AND lower(i.tx_hash)=lower($4))) ORDER BY i.created_at DESC LIMIT 1 FOR UPDATE OF i",
          [req.params.id, req.walletSession.wallet_address, req.walletSession.chain, txHash]
        );
        if (!found.rows.length) throw new Error("Active payment invoice not found");
        const invoice = found.rows[0];
        const testCheckoutEnabled = invoice.product_code === "test_banner_10" && process.env.CDEX_TEST_BANNER_CHECKOUT_ENABLED === "true";
        if (process.env.CDEX_PAYMENTS_ENABLED !== "true" && !testCheckoutEnabled) {
          throw new Error("Checkout is temporarily disabled while payment verification is being tested");
        }
        const normalizedHash = EVM.has(invoice.chain) ? txHash.toLowerCase() : txHash;
        if (invoice.tx_hash && invoice.tx_hash !== normalizedHash) throw new Error("A transaction has already been submitted for this invoice. Contact CDEX admin if it needs correction.");
        const duplicate = await client.query(
          "SELECT id FROM payment_invoices WHERE chain=$1 AND lower(tx_hash)=lower($2) AND id<>$3 LIMIT 1",
          [invoice.chain, normalizedHash, invoice.id]
        );
        if (duplicate.rows.length) throw new Error("This transaction has already been submitted for another invoice");
        // Verify the submitted transaction against the invoice before marking the order paid.
        // This performs the live chain/RPC checks, including the configured confirmation threshold.
        await verifyTransfer(invoice, normalizedHash);
        await client.query(
          "UPDATE payment_invoices SET tx_hash=$2, status='paid' WHERE id=$1",
          [invoice.id, normalizedHash]
        );
        await client.query(
          "UPDATE commerce_orders SET payment_status='paid', paid_at=NOW() WHERE id=$1 AND payment_status<>'paid'",
          [invoice.commerce_order_id]
        );
        await client.query("COMMIT");
        res.json({ status: "paid_pending_admin_review", order_id: invoice.commerce_order_id, message: "Blockchain payment verified. The order is paid and awaiting admin approval." });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    } catch (error) {
      res.status(400).json({ status: "pending", error: error.message || "Unable to submit transaction" });
    }
  });


  app.post("/api/admin/commerce/community-access-test", adminOnly, async (req, res) => {
    if (process.env.CDEX_TEST_CHECKOUT_ONLY !== "true" || process.env.CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED !== "true") {
      return res.status(404).json({ error: "Community access test is not enabled" });
    }
    const now = Date.now();
    const cases = [
      { name: "paid_unexpired", membership: { payment_status: "paid", expires_at: new Date(now + 86400000).toISOString() }, expected: true },
      { name: "unpaid_unexpired", membership: { payment_status: "pending", expires_at: new Date(now + 86400000).toISOString() }, expected: false },
      { name: "paid_expired", membership: { payment_status: "paid", expires_at: new Date(now - 1000).toISOString() }, expected: false },
      { name: "wrong_token_or_wallet", membership: null, expected: false }
    ];
    const results = cases.map(item => {
      const actual = isCommunityMembershipActive(item.membership, now);
      return { name: item.name, expected: item.expected, actual, passed: actual === item.expected };
    });
    res.json({ test_only: true, database_rows_created: false, invoice_created: false, membership_records_changed: false,
      passed: results.every(item => item.passed), results });
  });

  app.post("/api/admin/commerce/authorization-test-fixture", adminOnly, async (req, res) => {
    if (process.env.CDEX_TEST_CHECKOUT_ONLY !== "true" || process.env.CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED !== "true") {
      return res.status(404).json({ error: "Authorization test fixture is not enabled" });
    }
    try {
      const existing = await pool.query(
        "SELECT id, product_code, product_label, amount_usd, payment_status, review_status FROM commerce_orders WHERE details->>'authorization_test_fixture'='true' AND payment_status='unpaid' AND review_status='pending' ORDER BY created_at DESC LIMIT 1"
      );
      if (existing.rows.length) return res.json({ order: existing.rows[0], reused: true });
      const id = crypto.randomUUID();
      const details = {
        authorization_test_fixture: "true",
        project_name: "CDEX Authorization Workflow Test",
        token_name: "Authorization Test Token",
        contact_email: "test-only@invalid.example",
        tokens: [{ chain: "solana", address: "AUTHORIZATION_TEST_FIXTURE_ONLY" }],
        project_description: "Synthetic staging-only record. No payment invoice is created. Do not approve."
      };
      const result = await pool.query(
        `INSERT INTO commerce_orders
         (id, wallet_address, wallet_chain, product_code, product_label, amount_usd, payment_status, review_status, details)
         VALUES ($1,'AUTHORIZATION_TEST_FIXTURE','solana','premium_info_1',$2,299,'unpaid','pending',$3::jsonb)
         RETURNING id, product_code, product_label, amount_usd, payment_status, review_status, created_at`,
        [id, COMMERCE_PRODUCTS.premium_info_1.label + " · TEST ONLY", JSON.stringify(details)]
      );
      res.status(201).json({ order: result.rows[0], reused: false, invoice_created: false });
    } catch {
      res.status(500).json({ error: "Unable to create authorization test fixture" });
    }
  });

  app.post("/api/admin/commerce/authorization-paid-test-fixture", adminOnly, async (req, res) => {
    if (process.env.CDEX_TEST_CHECKOUT_ONLY !== "true" || process.env.CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED !== "true") {
      return res.status(404).json({ error: "Authorization test fixture is not enabled" });
    }
    try {
      const existing = await pool.query(
        "SELECT id, product_code, product_label, amount_usd, payment_status, review_status FROM commerce_orders WHERE details->>'premium_authorization_test_fixture'='true' AND payment_status='paid' AND review_status='pending' ORDER BY created_at DESC LIMIT 1"
      );
      if (existing.rows.length) return res.json({ order: existing.rows[0], reused: true, invoice_created: false, blockchain_payment: false });
      const id = crypto.randomUUID();
      const details = {
        premium_authorization_test_fixture: "true",
        project_name: "CDEX Premium Authorization Guard Test",
        token_name: "Synthetic Authorization Test Token",
        contact_email: "test-only@invalid.example",
        tokens: [{ chain: "solana", address: "AUTHORIZATION_TEST_FIXTURE_ONLY" }],
        project_description: "Synthetic staging-only paid fixture. No blockchain payment or invoice exists. Do not approve."
      };
      const result = await pool.query(
        `INSERT INTO commerce_orders
         (id, wallet_address, wallet_chain, product_code, product_label, amount_usd, payment_status, paid_at, review_status, authorization_verified, details)
         VALUES ($1,'PREMIUM_AUTHORIZATION_TEST_FIXTURE','solana','premium_info_1',$2,299,'paid',NOW(),'pending',FALSE,$3::jsonb)
         RETURNING id, product_code, product_label, amount_usd, payment_status, review_status, created_at`,
        [id, COMMERCE_PRODUCTS.premium_info_1.label + " · AUTHORIZATION TEST ONLY", JSON.stringify(details)]
      );
      res.status(201).json({ order: result.rows[0], reused: false, invoice_created: false, blockchain_payment: false });
    } catch {
      res.status(500).json({ error: "Unable to create paid authorization test fixture" });
    }
  });

  app.post("/api/admin/commerce/activation-test-fixture", adminOnly, async (req, res) => {
    if (process.env.CDEX_TEST_CHECKOUT_ONLY !== "true" || process.env.CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED !== "true") {
      return res.status(404).json({ error: "Activation test fixture is not enabled" });
    }
    try {
      const existing = await pool.query(
        "SELECT id, product_code, product_label, amount_usd, payment_status, review_status FROM commerce_orders WHERE details->>'activation_test_fixture'='true' AND review_status='pending' ORDER BY created_at DESC LIMIT 1"
      );
      if (existing.rows.length) return res.json({ order: existing.rows[0], reused: true, invoice_created: false });
      const id = crypto.randomUUID();
      const details = {
        activation_test_fixture: "true",
        project_name: "CDEX Staging Banner Activation Test",
        ad_text: "STAGING TEST ONLY · CDEX banner activation verification",
        destination_url: "https://example.com",
        project_description: "Synthetic staging-only paid fixture. No blockchain payment or invoice exists. Approve only to verify staging placement activation."
      };
      const result = await pool.query(
        `INSERT INTO commerce_orders
         (id, wallet_address, wallet_chain, product_code, product_label, amount_usd, payment_status, paid_at, review_status, details)
         VALUES ($1,'STAGING_ACTIVATION_FIXTURE','solana','banner_standard_1d',$2,99,'paid',NOW(),'pending',$3::jsonb)
         RETURNING id, product_code, product_label, amount_usd, payment_status, review_status, created_at`,
        [id, COMMERCE_PRODUCTS.banner_standard_1d.label + " · STAGING TEST ONLY", JSON.stringify(details)]
      );
      res.status(201).json({ order: result.rows[0], reused: false, invoice_created: false, blockchain_payment: false });
    } catch {
      res.status(500).json({ error: "Unable to create activation test fixture" });
    }
  });

  app.get("/api/admin/commerce/orders", adminOnly, async (req, res) => {
    try {
      const status = clean(req.query.status || "all", 20);
      const allowed = ["all", "unpaid", "paid", "approved", "rejected"];
      if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid order filter" });
      const where = status === "all" ? "" : status === "approved" || status === "rejected"
        ? "WHERE review_status=$1" : "WHERE payment_status=$1";
      const result = await pool.query(
        `SELECT * FROM (
           SELECT id::text AS id, wallet_address, wallet_chain, product_code, product_label, amount_usd,
                  payment_status, review_status, review_note, authorization_verified, details, created_at, paid_at
           FROM commerce_orders
           UNION ALL
           SELECT 'community:' || id::text AS id, wallet_address, chain AS wallet_chain,
                  'community_membership' AS product_code, 'Community Membership · 30 days' AS product_label,
                  200::numeric AS amount_usd, payment_status, review_status, review_note,
                  FALSE AS authorization_verified,
                  jsonb_build_object('token_chain', token_chain, 'token_address', token_address) AS details,
                  created_at, created_at AS paid_at
           FROM community_memberships
         ) AS paid_orders ${where} ORDER BY created_at DESC LIMIT 300`,
        status === "all" ? [] : [status]
      );
      res.json(result.rows);
    } catch {
      res.status(500).json({ error: "Unable to load commerce orders" });
    }
  });

  app.post("/api/admin/commerce/orders/:id/review", adminOnly, async (req, res) => {
    const decision = clean(req.body?.status, 20);
    const note = clean(req.body?.note, 1000);
    if (!["approved", "rejected", "pending"].includes(decision)) return res.status(400).json({ error: "Invalid review decision" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (String(req.params.id).startsWith("community:")) {
        const membershipId = String(req.params.id).slice("community:".length);
        const membership = await client.query("SELECT * FROM community_memberships WHERE id=$1 FOR UPDATE", [membershipId]);
        if (!membership.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Community membership not found" }); }
        if (decision === "approved" && membership.rows[0].payment_status !== "paid") {
          await client.query("ROLLBACK");
          return res.status(409).json({ error: "Only verified paid memberships can be approved" });
        }
        if (decision === "approved") {
          await client.query(
            "UPDATE community_memberships SET review_status='approved', review_note=$2, reviewed_by=$3, reviewed_at=NOW(), starts_at=NOW(), expires_at=NOW()+INTERVAL '30 days' WHERE id=$1",
            [membershipId, note, req.adminActor]
          );
        } else {
          await client.query(
            "UPDATE community_memberships SET review_status=$2, review_note=$3, reviewed_by=$4, reviewed_at=NOW() WHERE id=$1",
            [membershipId, decision, note, req.adminActor]
          );
        }
        await client.query(
          "INSERT INTO moderation_events (actor, action, target_type, target_key, note) VALUES ($1,$2,'community_membership',$3,$4)",
          [req.adminActor, decision, membershipId, note]
        );
        await client.query("COMMIT");
        return res.json({ id: req.params.id, review_status: decision });
      }
      const order = await client.query("SELECT * FROM commerce_orders WHERE id=$1 FOR UPDATE", [req.params.id]);
      if (!order.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Order not found" }); }
      const authorizationVerified = req.body?.authorization_verified === true;
      const approvalError = approvalGuardError(order.rows[0], decision);
      if (req.query.guard_test === "true") {
        const fixture = order.rows[0].details?.authorization_test_fixture === "true";
        if (process.env.CDEX_TEST_CHECKOUT_ONLY !== "true" || !fixture || decision !== "approved") {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "Unpaid approval guard test is available only for the staging authorization fixture." });
        }
        await client.query("ROLLBACK");
        if (approvalError) return res.status(409).json({ error: approvalError, guard_test: true, order_unchanged: true });
        return res.status(500).json({ error: "Guard did not reject the unpaid fixture", guard_test: true });
      }
      if (req.query.authorization_test === "true") {
        const fixture = order.rows[0].details?.premium_authorization_test_fixture === "true";
        if (process.env.CDEX_TEST_CHECKOUT_ONLY !== "true" || process.env.CDEX_AUTHORIZATION_TEST_FIXTURE_ENABLED !== "true" ||
            !fixture || order.rows[0].payment_status !== "paid" ||
            !order.rows[0].product_code.startsWith("premium_info_") || decision !== "approved") {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "Premium authorization test is available only for its paid staging fixture." });
        }
        const isVerified = authorizationVerified || order.rows[0].authorization_verified === true;
        await client.query("ROLLBACK");
        if (!isVerified) {
          return res.status(409).json({
            error: "Independent token-owner or authorized-representative verification is required before approval",
            authorization_test: true,
            order_unchanged: true
          });
        }
        return res.status(500).json({ error: "Authorization guard unexpectedly allowed the unverified fixture", authorization_test: true });
      }
      if (approvalError) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: approvalError });
      }
      if (decision === "approved" && order.rows[0].product_code.startsWith("premium_info_") && !authorizationVerified && !order.rows[0].authorization_verified) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Independent token-owner or authorized-representative verification is required before approval" });
      }
      await client.query(
        "UPDATE commerce_orders SET review_status=$2, review_note=$3, reviewed_by=$4, reviewed_at=NOW(), updated_at=NOW(), authorization_verified=CASE WHEN $5 THEN TRUE WHEN $2='rejected' THEN FALSE ELSE authorization_verified END WHERE id=$1",
        [req.params.id, decision, note, req.adminActor, authorizationVerified]
      );
      if (decision === "approved") {
        await client.query("UPDATE commerce_placements SET status='revoked' WHERE order_id=$1 AND status='active'", [req.params.id]);
        await activateOrderPlacements(client, order.rows[0]);
      } else {
        await client.query("UPDATE commerce_placements SET status='revoked' WHERE order_id=$1 AND status='active'", [req.params.id]);
      }
      await client.query(
        "INSERT INTO moderation_events (actor, action, target_type, target_key, note) VALUES ($1,$2,'commerce_order',$3,$4)",
        [req.adminActor, decision, req.params.id, note]
      );
      await client.query("COMMIT");
      res.json({ id: req.params.id, review_status: decision });
    } catch {
      await client.query("ROLLBACK");
      res.status(500).json({ error: "Unable to update order review" });
    } finally {
      client.release();
    }
  });
}
