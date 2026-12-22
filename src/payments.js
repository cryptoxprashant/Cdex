import crypto from "node:crypto";
import {
  JsonRpcProvider,
  Interface,
  getAddress,
  verifyMessage
} from "ethers";
import { Connection, PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { pool } from "./db.js";
import { PAYMENT_CHAINS, matchesPaymentConfig } from "./payment-config.js";
import rateLimit from "express-rate-limit";

const MEMBERSHIP_USD = process.env.CDEX_COMMUNITY_MEMBERSHIP_USD === "10" ? "10" : "200";
const MEMBERSHIP_DAYS = 30;
const CHALLENGE_MINUTES = 5;
const SESSION_HOURS = 12;
const INVOICE_MINUTES = 30;
const PAYMENT_AMOUNT_TOLERANCE_USD = "0.05";
export const PRE_INVOICE_GRACE_MS = 2 * 60 * 1000;

export function isWithinInvoiceWindow(timestampMs, invoice, graceMs = PRE_INVOICE_GRACE_MS) {
  const createdAt = new Date(invoice.created_at).getTime();
  const expiresAt = new Date(invoice.expires_at).getTime();
  return Number.isFinite(timestampMs) && Number.isFinite(createdAt) && Number.isFinite(expiresAt) &&
    timestampMs >= createdAt - graceMs && timestampMs <= expiresAt;
}

function paymentToleranceAtomic(chain) {
  const config = PAYMENT_CHAINS[chain];
  if (!config || !Number.isInteger(config.decimals) || config.decimals < 2) {
    throw new Error("Unsupported payment precision for tolerance calculation");
  }
  const [whole, fraction = ""] = PAYMENT_AMOUNT_TOLERANCE_USD.split(".");
  return (BigInt(whole + fraction) * (10n ** BigInt(config.decimals - fraction.length)));
}
const walletAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const paymentVerifyLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

const TRANSFER_INTERFACE = new Interface([
  "event Transfer(address indexed from,address indexed to,uint256 value)"
]);

export function findEvmUsdtTransfer(logs, invoice, expectedToken, expectedReceiver, toleranceAtomic = 0n) {
  const token = getAddress(expectedToken);
  const receiver = getAddress(expectedReceiver);
  const expectedAmount = BigInt(invoice.amount_atomic);
  for (let index = 0; index < logs.length; index++) {
    const log = logs[index];
    try {
      if (getAddress(log.address) !== token) continue;
      const parsed = TRANSFER_INTERFACE.parseLog(log);
      if (
        parsed &&
        getAddress(parsed.args.from) === getAddress(invoice.wallet_address) &&
        getAddress(parsed.args.to) === receiver &&
        parsed.args.value >= expectedAmount - toleranceAtomic &&
        parsed.args.value <= expectedAmount + toleranceAtomic
      ) {
        return { eventIndex: index, amountAtomic: parsed.args.value.toString() };
      }
    } catch {}
  }
  return null;
}



const hashToken = value =>
  crypto.createHash("sha256").update(value).digest("hex");

function normalizeWallet(chain, wallet) {
  if (typeof wallet !== "string" || wallet.length > 100) {
    throw new Error("Invalid wallet address");
  }
  if (["ethereum", "bsc", "polygon"].includes(chain)) {
    return getAddress(wallet);
  }
  if (chain === "solana") {
    return new PublicKey(wallet).toBase58();
  }
  if (chain === "tron") {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(wallet)) throw new Error("Invalid Tron address");
    return wallet;
  }
  throw new Error("Unsupported payment network");
}

function amountAtomic(decimals, usdAmount) {
  return (BigInt(usdAmount) * (10n ** BigInt(decimals))).toString();
}

async function verifyWalletSignature(chain, wallet, message, signature) {
  if (["ethereum", "bsc", "polygon", "avalanche"].includes(chain)) {
    return getAddress(verifyMessage(message, signature)) === getAddress(wallet);
  }
  if (chain === "tron") {
    const decoded = bs58.decode(wallet);
    if (decoded.length !== 25) return false;
    const payload = decoded.slice(0, 21);
    const checksum = crypto.createHash("sha256").update(
      crypto.createHash("sha256").update(payload).digest()
    ).digest().subarray(0, 4);
    if (!crypto.timingSafeEqual(checksum, decoded.slice(21))) return false;
    const tronAddress = "0x" + Buffer.from(payload.slice(1)).toString("hex");
    return getAddress(verifyMessage(message, signature)) === getAddress(tronAddress);
  }
  if (chain === "solana") {
    const publicKey = new PublicKey(wallet);
    const sig = bs58.decode(signature);
    return nacl.sign.detached.verify(
      Buffer.from(message, "utf8"),
      sig,
      publicKey.toBytes()
    );
  }
  return false;
}

export async function requireWalletSession(req, res, next) {
  try {
    const bearer = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
    if (!bearer) return res.status(401).json({ error: "Wallet session required" });
    const tokenHash = hashToken(bearer[1]);
    const result = await pool.query(
      `SELECT wallet_address, chain
       FROM wallet_sessions
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()`,
      [tokenHash]
    );
    if (!result.rows.length) return res.status(401).json({ error: "Wallet session expired or invalid" });
    req.walletSession = result.rows[0];
    next();
  } catch (error) {
    res.status(500).json({ error: "Unable to validate wallet session" });
  }
}

async function verifyEvmPayment(chain, txHash, invoice, toleranceAtomic = 0n) {
  const config = PAYMENT_CHAINS[chain];
  if (!matchesPaymentConfig(chain, invoice)) throw new Error("Invoice token or receiver does not match the approved payment configuration");
  const rpc = config.rpc();
  if (!rpc) throw new Error(`${chain.toUpperCase()} RPC URL is not configured`);
  const provider = new JsonRpcProvider(rpc);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== config.chainId) throw new Error("RPC network does not match selected chain");

  const receipt = await provider.getTransactionReceipt(txHash);
  if (!receipt || receipt.status !== 1) throw new Error("Transaction is not confirmed successfully");
  const confirmations = (await provider.getBlockNumber()) - receipt.blockNumber + 1;
  if (confirmations < config.confirmations) {
    throw new Error(`Waiting for confirmations (${confirmations}/${config.confirmations})`);
  }
  const transaction = await provider.getTransaction(txHash);
  const minedBlock = await provider.getBlock(receipt.blockNumber);
  if (!minedBlock || !isWithinInvoiceWindow(minedBlock.timestamp * 1000, invoice)) {
    throw new Error("Transaction was not made during this invoice validity window");
  }
  if (!transaction || getAddress(transaction.from) !== getAddress(invoice.wallet_address)) {
    throw new Error("Transaction sender does not match the verified wallet");
  }

  const match = findEvmUsdtTransfer(receipt.logs, invoice, config.token, config.receiver, toleranceAtomic);
  if (!match) throw new Error("No matching USDT transfer to the CDEX receiving wallet was found");
  return match;
}

export function findSolanaUsdtTransfer(tx, invoice, toleranceAtomic = 0n) {
  const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  // Parsed RPC responses may expose account keys as PublicKey objects,
  // { pubkey: PublicKey } entries, or base58 strings. Normalize all forms.
  const keys = tx.transaction.message.accountKeys.map(item => {
    const key = item?.pubkey ?? item;
    return typeof key === "string" ? key : key?.toBase58 ? key.toBase58() : String(key);
  });
  const pre = tx.meta.preTokenBalances || [];
  const post = tx.meta.postTokenBalances || [];
  const instructions = [
    ...tx.transaction.message.instructions,
    ...(tx.meta.innerInstructions || []).flatMap(item => item.instructions || [])
  ];
  const expected = BigInt(invoice.amount_atomic);

  for (let index = 0; index < instructions.length; index++) {
    const instruction = instructions[index];
    const programId = instruction.programId?.toBase58
      ? instruction.programId.toBase58()
      : String(instruction.programId || "");
    if (programId !== tokenProgram || !instruction.parsed) continue;
    const type = instruction.parsed.type;
    const info = instruction.parsed.info || {};
    if (type !== "transfer" && type !== "transferChecked") continue;

    const sourceIndex = keys.indexOf(info.source);
    const destinationIndex = keys.indexOf(info.destination);
    if (sourceIndex < 0 || destinationIndex < 0) continue;
    const sourceBalance = pre.find(item => item.accountIndex === sourceIndex);
    const destinationBalance = post.find(item => item.accountIndex === destinationIndex);
    const mint = info.mint || destinationBalance?.mint;
    const rawAmount = info.amount ?? info.tokenAmount?.amount;
    const sourceOwner = sourceBalance?.owner;
    const destinationOwner = destinationBalance?.owner;
    const authority = info.authority || info.multisigAuthority;

    // The invoice receiver is a wallet owner; SPL transfers target its
    // associated token account. Also accept a direct receiver token account
    // if its address itself is the configured receiver. Never accept a
    // destination merely because it is a token account controlled by another owner.
    const destinationMatches = info.destination === PAYMENT_CHAINS.solana.receiver ||
      destinationOwner === PAYMENT_CHAINS.solana.receiver;

    if (
      mint === PAYMENT_CHAINS.solana.mint &&
      sourceBalance?.mint === PAYMENT_CHAINS.solana.mint &&
      destinationBalance?.mint === PAYMENT_CHAINS.solana.mint &&
      sourceOwner === invoice.wallet_address &&
      destinationMatches &&
      authority === invoice.wallet_address &&
      rawAmount !== undefined &&
      BigInt(rawAmount) >= expected - toleranceAtomic &&
      BigInt(rawAmount) <= expected + toleranceAtomic
    ) {
      return { eventIndex: index, amountAtomic: String(rawAmount) };
    }
  }
  return null;
}

async function verifySolanaPayment(txHash, invoice, toleranceAtomic = 0n) {
  if (!matchesPaymentConfig("solana", invoice)) {
    throw new Error("Invoice token or receiver does not match the approved payment configuration");
  }
  const connection = new Connection(PAYMENT_CHAINS.solana.rpc(), "finalized");
  const tx = await connection.getParsedTransaction(txHash, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 0
  });
  if (!tx || !tx.meta || tx.meta.err) throw new Error("Solana transaction is not finalized successfully");
  if (!tx.blockTime || !isWithinInvoiceWindow(tx.blockTime * 1000, invoice)) {
    throw new Error("Transaction was not made during this invoice validity window");
  }
  const match = findSolanaUsdtTransfer(tx, invoice, toleranceAtomic);
  if (!match) throw new Error("No exact finalized USDT SPL transfer from this wallet to CDEX was found");
  return match;
}

export async function verifyTronPayment(txHash, invoice, toleranceAtomic = 0n) {
  const config = PAYMENT_CHAINS.tron;
  if (!matchesPaymentConfig("tron", invoice)) throw new Error("Invoice token or receiver does not match the approved payment configuration");
  const base = config.rpc().replace(/\/$/, "");
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (process.env.TRONGRID_API_KEY) headers["TRON-PRO-API-KEY"] = process.env.TRONGRID_API_KEY;
  const [eventsResponse, blockResponse] = await Promise.all([
    fetch(base + "/v1/transactions/" + encodeURIComponent(txHash) + "/events?only_confirmed=true", { headers, signal: AbortSignal.timeout(12000) }),
    fetch(base + "/wallet/getnowblock", { method: "POST", headers, body: "{}", signal: AbortSignal.timeout(12000) })
  ]);
  if (!eventsResponse.ok || !blockResponse.ok) throw new Error("TronGrid verification request failed");
  const eventsBody = await eventsResponse.json();
  const blockBody = await blockResponse.json();
  const latest = Number(blockBody?.block_header?.raw_data?.number);
  const events = eventsBody.data || [];
  const expected = BigInt(invoice.amount_atomic);
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const result = event.result || {};
    const block = Number(event.block_number || 0);
    if (event.event_name !== "Transfer" || event.contract_address !== config.token) continue;
    if (result.from !== invoice.wallet_address || result.to !== config.receiver) continue;
    const received = BigInt(result.value || "0");
    if (received < expected - toleranceAtomic || received > expected + toleranceAtomic) continue;
    if (!block || !Number.isFinite(latest) || latest - block + 1 < config.confirmations) throw new Error("Waiting for Tron confirmations");
    const timestamp = Number(event.block_timestamp || 0);
    if (!timestamp || !isWithinInvoiceWindow(timestamp, invoice)) {
      throw new Error("Transaction was not made during this invoice validity window");
    }
    return { eventIndex: index, amountAtomic: String(result.value) };
  }
  throw new Error("No exact confirmed USDT TRC-20 transfer to the CDEX receiving wallet was found");
}

export async function verifyChainPayment(chain, txHash, invoice, toleranceAtomic = 0n) {
  if (["ethereum", "bsc", "polygon", "avalanche"].includes(chain)) {
    if (!/^0x[0-9a-f]{64}$/i.test(txHash)) throw new Error("Invalid EVM transaction hash");
    return verifyEvmPayment(chain, txHash, invoice, toleranceAtomic);
  }
  if (chain === "tron") {
    if (!/^[A-Za-z0-9]{64,70}$/.test(txHash)) throw new Error("Invalid Tron transaction ID");
    return verifyTronPayment(txHash, invoice, toleranceAtomic);
  }
  if (chain === "solana") {
    try {
      if (bs58.decode(txHash).length !== 64) throw new Error("Invalid Solana signature");
    } catch {
      throw new Error("Invalid Solana transaction signature");
    }
    return verifySolanaPayment(txHash, invoice, toleranceAtomic);
  }
  throw new Error("Unsupported payment network");
}

export async function activateMembership(client, invoice) {
  const universal = process.env.CDEX_COMMUNITY_UNIVERSAL_MEMBERSHIP === "true";
  const membershipTokenChain = universal ? "*" : invoice.token_chain;
  const membershipTokenAddress = universal ? "*" : invoice.token_address;
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))", [
    invoice.wallet_address.toLowerCase(), universal ? "CDEX:UNIVERSAL" : invoice.token_chain + ":" + invoice.token_address.toLowerCase()
  ]);
  const current = await client.query(
    `SELECT id, expires_at FROM community_memberships
     WHERE lower(wallet_address) = lower($1) AND chain = $2
       AND token_chain = $3 AND lower(token_address) = lower($4)
     ORDER BY expires_at DESC NULLS LAST LIMIT 1 FOR UPDATE`,
    [invoice.wallet_address, invoice.chain, membershipTokenChain, membershipTokenAddress]
  );
  const now = new Date();
  const existingExpiry = current.rows[0]?.expires_at
    ? new Date(current.rows[0].expires_at)
    : now;
  const startsAt = existingExpiry > now ? existingExpiry : now;
  const expiresAt = new Date(startsAt.getTime() + MEMBERSHIP_DAYS * 86400000);

  if (current.rows.length) {
    await client.query(
      `UPDATE community_memberships
       SET payment_status='paid',
           starts_at=CASE WHEN expires_at > NOW() THEN starts_at ELSE $2 END,
           expires_at=$3
       WHERE id=$1`,
      [current.rows[0].id, startsAt, expiresAt]
    );
  } else {
    await client.query(
      `INSERT INTO community_memberships
       (wallet_address, chain, token_chain, token_address, payment_status, starts_at, expires_at)
       VALUES ($1,$2,$3,$4,'paid',$5,$6)`,
      [invoice.wallet_address, invoice.chain, membershipTokenChain, membershipTokenAddress, startsAt, expiresAt]
    );
  }
  return expiresAt;
}

export function registerPaymentRoutes(app) {
  app.use("/api/community/invoices", (req, res, next) => {
    if (process.env.CDEX_PAYMENTS_ENABLED !== "true") {
      return res.status(503).json({ error: "Community checkout is disabled pending payment verification tests" });
    }
    if (process.env.CDEX_TEST_CHECKOUT_ONLY === "true") {
      return res.status(503).json({ error: "Community checkout is paused during the isolated 10 USDT payment test" });
    }
    next();
  });
  // Revoke the current signed wallet session so every browser using this token loses access.
  app.post("/api/community/logout", requireWalletSession, async (req, res) => {
    try {
      // requireWalletSession has already validated the bearer token and attached
      // the verified wallet identity. Do not parse the Authorization header twice.
      // Revoke every active browser session for this wallet and network.
      const result = await pool.query(
        "UPDATE wallet_sessions SET revoked_at=NOW() WHERE lower(wallet_address)=lower($1) AND lower(chain)=lower($2) AND revoked_at IS NULL RETURNING token_hash",
        [req.walletSession.wallet_address, req.walletSession.chain]
      );
      res.json({ revoked: true, sessions_revoked: result.rowCount });
    } catch {
      res.status(500).json({ error: "Unable to revoke wallet session" });
    }
  });

  app.post("/api/community/challenge", walletAuthLimiter, async (req, res) => {
    try {
      const chain = String(req.body.chain || "").toLowerCase();
      const wallet = normalizeWallet(chain, req.body.wallet);
      const nonce = crypto.randomBytes(32).toString("hex");
      const issuedAt = new Date();
      const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_MINUTES * 60000);
      const message = [
        "THE CDEX Community Membership Wallet Verification",
        `Network: ${chain}`,
        `Wallet: ${wallet}`,
        `Nonce: ${nonce}`,
        `Issued At: ${issuedAt.toISOString()}`,
        `Expires At: ${expiresAt.toISOString()}`,
        "This signature does not authorize a token transfer."
      ].join("\n");

      await pool.query(
        `INSERT INTO wallet_challenges
         (nonce_hash, chain, wallet_address, message, expires_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [hashToken(nonce), chain, wallet, message, expiresAt]
      );
      res.json({ message, expires_at: expiresAt.toISOString() });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.post("/api/community/verify-wallet", walletAuthLimiter, async (req, res) => {
    const client = await pool.connect();
    try {
      const { chain, wallet, message, signature } = req.body || {};
      if (!chain || !wallet || !message || !signature) {
        return res.status(400).json({ error: "chain, wallet, message and signature are required" });
      }
      const normalizedWallet = normalizeWallet(String(chain).toLowerCase(), wallet);
      await client.query("BEGIN");
      const challenge = await client.query(
        `SELECT id, nonce_hash FROM wallet_challenges
         WHERE chain=$1 AND wallet_address=$2
           AND message=$3 AND consumed_at IS NULL AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [String(chain).toLowerCase(), normalizedWallet, message]
      );
      if (!challenge.rows.length) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "Challenge expired or already used" });
      }

      const valid = await verifyWalletSignature(
        String(chain).toLowerCase(), normalizedWallet, message, signature
      );
      if (!valid) {
        await client.query("ROLLBACK");
        return res.status(401).json({ error: "Wallet signature is invalid" });
      }

      await client.query(
        "UPDATE wallet_challenges SET consumed_at=NOW() WHERE id=$1 AND consumed_at IS NULL",
        [challenge.rows[0].id]
      );
      const sessionToken = crypto.randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600000);
      await client.query(
        `INSERT INTO wallet_sessions (token_hash, wallet_address, chain, expires_at)
         VALUES ($1,$2,$3,$4)`,
        [hashToken(sessionToken), normalizedWallet, String(chain).toLowerCase(), expiresAt]
      );
      await client.query("COMMIT");
      res.json({ session_token: sessionToken, expires_at: expiresAt.toISOString() });
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      res.status(400).json({ error: error.message });
    } finally {
      client.release();
    }
  });

  app.post("/api/community/invoices", walletAuthLimiter, requireWalletSession, async (req, res) => {
    try {
      const chain = req.walletSession.chain;
      const config = PAYMENT_CHAINS[chain];
      if (!config) return res.status(400).json({ error: "Unsupported payment network" });
      const invoiceId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + INVOICE_MINUTES * 60000);
      const tokenChain = String(req.body?.token_chain || "").toLowerCase();
      const tokenAddress = String(req.body?.token_address || "").trim();
      if (!tokenChain || !tokenAddress || tokenAddress.length > 128) {
        return res.status(400).json({ error: "Approved token network and contract address are required" });
      }
      // Community membership is universal; any token already discovered by the CDEX scanner can have a room.
      const knownToken = await pool.query(
        `SELECT 1 FROM pairs
         WHERE chain=$1 AND (
           lower(token0_address)=lower($2) OR lower(token1_address)=lower($2)
         ) LIMIT 1`,
        [tokenChain, tokenAddress]
      );
      if (!knownToken.rows.length) return res.status(404).json({ error: "Token not found in CDEX markets" });
      const amount = amountAtomic(config.decimals, MEMBERSHIP_USD);
      await pool.query(
        `INSERT INTO payment_invoices
         (id, purpose, wallet_address, chain, token_contract, receiver_address,
          amount_atomic, amount_display, token_symbol, status, expires_at, token_chain, token_address)
         VALUES ($1,'community_membership',$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10,$11)`,
        [
          invoiceId, req.walletSession.wallet_address, chain,
          config.token || config.mint, config.receiver, amount,
          MEMBERSHIP_USD, config.symbol, expiresAt, tokenChain, tokenAddress
        ]
      );
      res.status(201).json({
        invoice_id: invoiceId,
        purpose: "community_membership",
        amount: MEMBERSHIP_USD,
        token: config.symbol,
        chain,
        token_chain: tokenChain,
        token_address: tokenAddress,
        receiver: config.receiver,
        asset_contract: config.token || config.mint,
        decimals: config.decimals,
        expires_at: expiresAt.toISOString()
      });
    } catch (error) {
      res.status(500).json({ error: "Unable to create payment invoice" });
    }
  });

  app.post("/api/community/invoices/:id/verify", paymentVerifyLimiter, requireWalletSession, async (req, res) => {
    const submittedTxHash = String(req.body?.tx_hash || "").trim();
    if (!submittedTxHash || submittedTxHash.length > 150) {
      return res.status(400).json({ error: "A valid transaction hash or signature is required" });
    }

    let invoiceResult;
    try {
      invoiceResult = await pool.query(
        `SELECT * FROM payment_invoices
         WHERE id=$1 AND wallet_address=$2 AND chain=$3 AND purpose='community_membership'`,
        [req.params.id, req.walletSession.wallet_address, req.walletSession.chain]
      );
    } catch (error) {
      return res.status(500).json({ error: "Unable to load payment invoice" });
    }
    if (!invoiceResult.rows.length) return res.status(404).json({ error: "Invoice not found" });
    const invoice = invoiceResult.rows[0];
    const txHash = ["ethereum", "bsc", "polygon", "avalanche"].includes(invoice.chain)
      ? submittedTxHash.toLowerCase()
      : submittedTxHash;
    if (invoice.status === "paid") {
      if (invoice.tx_hash !== txHash) {
        return res.status(409).json({ error: "Invoice was already paid with a different transaction" });
      }
      return res.json({ status: "paid", expires_at: invoice.membership_expires_at });
    }
    if (new Date(invoice.expires_at) < new Date()) return res.status(410).json({ error: "Invoice expired" });

    try {
      const event = await verifyChainPayment(invoice.chain, txHash, invoice, paymentToleranceAtomic(invoice.chain));
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const locked = await client.query(
          "SELECT * FROM payment_invoices WHERE id=$1 AND status='pending' AND expires_at > NOW() FOR UPDATE",
          [invoice.id]
        );
        if (!locked.rows.length) throw new Error("Invoice expired or is no longer pending");

        // A chain transaction can be submitted for verification more than once.
        // Keep the unique event constraint, but make retries safe and refuse to
        // attach an already-claimed transfer to a different invoice or wallet.
        await client.query(
          `INSERT INTO payment_events (chain, tx_hash, event_index, invoice_id, wallet_address, amount_atomic)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT DO NOTHING`,
          [invoice.chain, txHash, event.eventIndex, invoice.id, invoice.wallet_address, event.amountAtomic]
        );
        const recordedEvent = await client.query(
          `SELECT invoice_id, wallet_address, amount_atomic
           FROM payment_events
           WHERE chain=$1 AND tx_hash=$2 AND event_index=$3
           FOR UPDATE`,
          [invoice.chain, txHash, event.eventIndex]
        );
        const priorEvent = recordedEvent.rows[0];
        if (
          !priorEvent ||
          priorEvent.invoice_id !== invoice.id ||
          priorEvent.wallet_address !== invoice.wallet_address ||
          String(priorEvent.amount_atomic) !== String(event.amountAtomic)
        ) {
          throw new Error("This blockchain transfer has already been recorded and cannot be applied to another invoice");
        }
        const expiresAt = await activateMembership(client, invoice);
        await client.query(
          `UPDATE payment_invoices
           SET status='paid', tx_hash=$2, paid_at=NOW(), membership_expires_at=$3
           WHERE id=$1`,
          [invoice.id, txHash, expiresAt]
        );
        await client.query("COMMIT");
        res.json({ status: "paid", membership_expires_at: expiresAt.toISOString() });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      res.status(400).json({ status: "pending", error: error.message });
    }
  });

  app.get("/api/community/me", requireWalletSession, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT chain, starts_at, expires_at
         FROM community_memberships
         WHERE wallet_address=$1 AND chain=$2
           AND (($5::boolean = true AND token_chain='*' AND token_address='*')
             OR (token_chain=$3 AND lower(token_address)=lower($4)))
           AND payment_status='paid' AND expires_at > NOW()
         ORDER BY expires_at DESC LIMIT 1`,
        [req.walletSession.wallet_address, req.walletSession.chain,
          String(req.query.token_chain || "").toLowerCase(), String(req.query.token_address || ""),
          process.env.CDEX_COMMUNITY_UNIVERSAL_MEMBERSHIP === "true"]
      );
      res.json({
        wallet: req.walletSession.wallet_address,
        chain: req.walletSession.chain,
        active: result.rows.length > 0,
        membership: result.rows[0] || null
      });
    } catch (error) {
      res.status(500).json({ error: "Unable to load Community membership" });
    }
  });
}

export async function requireActiveCommunityMember(req, res, next) {
  try {
    const tokenChain = String(req.params.tokenChain || req.query.token_chain || "").toLowerCase();
    const tokenAddress = String(req.params.tokenAddress || req.query.token_address || "");
    if (!tokenChain || !tokenAddress) return res.status(400).json({ error: "Token room identity is required" });
    const active = await isActiveCommunityMember(
      req.walletSession.wallet_address,
      req.walletSession.chain,
      tokenChain,
      tokenAddress
    );
    if (!active) return res.status(403).json({ error: "Active CDEX Community membership required" });
    next();
  } catch (error) {
    res.status(500).json({ error: "Unable to verify Community membership" });
  }
}

export function isCommunityMembershipActive(membership, now = Date.now()) {
  if (!membership || membership.payment_status !== "paid") return false;
  const expiry = new Date(membership.expires_at).getTime();
  return Number.isFinite(expiry) && expiry > now;
}

export async function isActiveCommunityMember(wallet, chain, tokenChain, tokenAddress) {
  const result = await pool.query(
    `SELECT payment_status, expires_at FROM community_memberships
     WHERE lower(wallet_address)=lower($1) AND chain=$2
       AND ((token_chain=$3 AND lower(token_address)=lower($4))
         OR ($5::boolean = true AND token_chain='*' AND token_address='*'))
     ORDER BY expires_at DESC NULLS LAST LIMIT 1`,
    [wallet, chain, tokenChain, tokenAddress, process.env.CDEX_COMMUNITY_UNIVERSAL_MEMBERSHIP === "true"]
  );
  return isCommunityMembershipActive(result.rows[0]);
}
