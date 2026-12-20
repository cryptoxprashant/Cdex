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
import { TronWeb, Trx } from "tronweb";
import { pool } from "./db.js";
import rateLimit from "express-rate-limit";

const MEMBERSHIP_USD = "200";
const MEMBERSHIP_DAYS = 30;
const CHALLENGE_MINUTES = 5;
const SESSION_HOURS = 12;
const INVOICE_MINUTES = 30;
const walletAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const paymentVerifyLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

const TRANSFER_INTERFACE = new Interface([
  "event Transfer(address indexed from,address indexed to,uint256 value)"
]);

const PAYMENT_CHAINS = {
  ethereum: {
    chainId: 1,
    rpc: () => process.env.ETH_RPC_URL,
    token: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6,
    confirmations: 12,
    symbol: "USDT"
  },
  bsc: {
    chainId: 56,
    rpc: () => process.env.BSC_RPC_URL,
    token: "0x55d398326f99059fF775485246999027B3197955",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 18,
    confirmations: 15,
    symbol: "BSC-USD"
  },
  polygon: {
    chainId: 137,
    rpc: () => process.env.POLYGON_RPC_URL || "https://polygon-rpc.com",
    token: "0xc2132D05D31c914a87C6611C10748AEb04B58E8F",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6,
    confirmations: 128,
    symbol: "USDT0"
  },
  solana: {
    rpc: () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    receiver: "A8jr1iTkWxXTdN6WYv1Unt3J7se27K2FoLGw8JUfg7un",
    decimals: 6,
    symbol: "USDT"
  },
  tron: {
    rpc: () => process.env.TRON_RPC_URL || "https://api.trongrid.io",
    token: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
    receiver: "TYU6y6NLK47q72RDjx8R8u1Rq2bqA4Muw8",
    decimals: 6,
    symbol: "USDT"
  }
};

const hashToken = value =>
  crypto.createHash("sha256").update(value).digest("hex");

function normalizeWallet(chain, wallet) {
  if (typeof wallet !== "string" || wallet.length > 100) {
    throw new Error("Invalid wallet address");
  }
  if (chain === "ethereum" || chain === "bsc" || chain === "polygon") {
    return getAddress(wallet);
  }
  if (chain === "solana") {
    return new PublicKey(wallet).toBase58();
  }
  if (chain === "tron") {
    if (!TronWeb.isAddress(wallet)) throw new Error("Invalid Tron address");
    return wallet;
  }
  throw new Error("Unsupported payment network");
}

function amountAtomic(decimals) {
  return (200n * (10n ** BigInt(decimals))).toString();
}

async function verifyWalletSignature(chain, wallet, message, signature) {
  if (chain === "ethereum" || chain === "bsc" || chain === "polygon") {
    return getAddress(verifyMessage(message, signature)) === getAddress(wallet);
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
  if (chain === "tron") {
    const tron = new TronWeb({ fullHost: PAYMENT_CHAINS.tron.rpc() });
    const recovered = Trx.verifyMessageV2(message, signature);
    return String(recovered).toLowerCase() === wallet.toLowerCase();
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

async function verifyEvmPayment(chain, txHash, invoice) {
  const config = PAYMENT_CHAINS[chain];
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
  if (!minedBlock || minedBlock.timestamp * 1000 < new Date(invoice.created_at).getTime() ||
      minedBlock.timestamp * 1000 > new Date(invoice.expires_at).getTime()) {
    throw new Error("Transaction was not made during this invoice validity window");
  }
  if (!transaction || getAddress(transaction.from) !== getAddress(invoice.wallet_address)) {
    throw new Error("Transaction sender does not match the verified wallet");
  }

  const expectedAmount = BigInt(invoice.amount_atomic);
  const expectedReceiver = getAddress(config.receiver);
  const expectedToken = getAddress(config.token);
  const matches = [];

  for (let index = 0; index < receipt.logs.length; index++) {
    const log = receipt.logs[index];
    if (getAddress(log.address) !== expectedToken) continue;
    try {
      const parsed = TRANSFER_INTERFACE.parseLog(log);
      if (
        parsed &&
        getAddress(parsed.args.from) === getAddress(invoice.wallet_address) &&
        getAddress(parsed.args.to) === expectedReceiver &&
        parsed.args.value === expectedAmount
      ) {
        matches.push({ eventIndex: index, amountAtomic: parsed.args.value.toString() });
      }
    } catch {}
  }
  if (!matches.length) throw new Error("No exact USDT transfer to the CDEX receiving wallet was found");
  return matches[0];
}

async function verifySolanaPayment(txHash, invoice) {
  const connection = new Connection(PAYMENT_CHAINS.solana.rpc(), "finalized");
  const tx = await connection.getParsedTransaction(txHash, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 0
  });
  if (!tx || !tx.meta || tx.meta.err) throw new Error("Solana transaction is not finalized successfully");
  if (!tx.blockTime || tx.blockTime * 1000 < new Date(invoice.created_at).getTime() ||
      tx.blockTime * 1000 > new Date(invoice.expires_at).getTime()) {
    throw new Error("Transaction was not made during this invoice validity window");
  }

  const keys = tx.transaction.message.accountKeys.map(item =>
    item.pubkey ? item.pubkey.toBase58() : item.toBase58()
  );
  const pre = tx.meta.preTokenBalances || [];
  const post = tx.meta.postTokenBalances || [];
  const instructions = [
    ...tx.transaction.message.instructions,
    ...(tx.meta.innerInstructions || []).flatMap(item => item.instructions || [])
  ];
  const expected = BigInt(invoice.amount_atomic);

  for (let index = 0; index < instructions.length; index++) {
    const instruction = instructions[index];
    if (!instruction.parsed) continue;
    const type = instruction.parsed.type;
    const info = instruction.parsed.info || {};
    if (type !== "transfer" && type !== "transferChecked") continue;

    const mint = info.mint ||
      post.find(item => item.accountIndex === keys.indexOf(info.destination))?.mint;
    if (mint !== PAYMENT_CHAINS.solana.mint) continue;

    const sourceIndex = keys.indexOf(info.source);
    const destinationIndex = keys.indexOf(info.destination);
    const sourceOwner =
      info.authority ||
      pre.find(item => item.accountIndex === sourceIndex)?.owner;
    const destinationOwner =
      post.find(item => item.accountIndex === destinationIndex)?.owner;
    const rawAmount = info.amount ?? info.tokenAmount?.amount;

    if (
      sourceOwner === invoice.wallet_address &&
      destinationOwner === PAYMENT_CHAINS.solana.receiver &&
      rawAmount !== undefined &&
      BigInt(rawAmount) === expected
    ) {
      return { eventIndex: index, amountAtomic: String(rawAmount) };
    }
  }
  throw new Error("No exact finalized USDT SPL transfer from this wallet to CDEX was found");
}

async function verifyTronPayment(txHash, invoice) {
  const base = PAYMENT_CHAINS.tron.rpc().replace(/\/$/, "");
  const headers = { "content-type": "application/json" };
  if (process.env.TRONGRID_API_KEY) headers["TRON-PRO-API-KEY"] = process.env.TRONGRID_API_KEY;

  const response = await fetch(`${base}/walletsolidity/gettransactioninfobyid`, {
    method: "POST",
    headers,
    body: JSON.stringify({ value: txHash }),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("Unable to query confirmed Tron transaction");
  const info = await response.json();
  if (!info.id || info.receipt?.result !== "SUCCESS") {
    throw new Error("Tron transaction is not solidified successfully");
  }
  if (!info.blockTimeStamp || info.blockTimeStamp < new Date(invoice.created_at).getTime() ||
      info.blockTimeStamp > new Date(invoice.expires_at).getTime()) {
    throw new Error("Transaction was not made during this invoice validity window");
  }

  const expectedContract = TronWeb.address.toHex(PAYMENT_CHAINS.tron.token).slice(2).toLowerCase();
  const expectedReceiver = PAYMENT_CHAINS.tron.receiver.toLowerCase();
  const expectedAmount = BigInt(invoice.amount_atomic);
  const transferTopic = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

  for (let index = 0; index < (info.log || []).length; index++) {
    const log = info.log[index];
    if (String(log.address || "").replace(/^41/, "").toLowerCase() !== expectedContract) continue;
    if (String(log.topics?.[0] || "").toLowerCase() !== transferTopic) continue;
    if (!log.topics?.[1] || !log.topics?.[2]) continue;
    const from = TronWeb.address.fromHex("41" + log.topics[1].slice(-40));
    const to = TronWeb.address.fromHex("41" + log.topics[2].slice(-40));
    const rawData = String(log.data || "").replace(/^0x/, "");
    if (!/^[0-9a-fA-F]{64}$/.test(rawData)) continue;
    const amount = BigInt("0x" + rawData);
    if (
      from.toLowerCase() === invoice.wallet_address.toLowerCase() &&
      to === expectedReceiver &&
      amount === expectedAmount
    ) {
      return { eventIndex: index, amountAtomic: amount.toString() };
    }
  }
  throw new Error("No exact confirmed TRC-20 USDT transfer from this wallet to CDEX was found");
}

async function verifyChainPayment(chain, txHash, invoice) {
  if (chain === "ethereum" || chain === "bsc" || chain === "polygon") {
    if (!/^0x[0-9a-f]{64}$/i.test(txHash)) throw new Error("Invalid EVM transaction hash");
  } else if (chain === "tron") {
    if (!/^[0-9a-fA-F]{64}$/.test(txHash)) throw new Error("Invalid Tron transaction hash");
  } else if (chain === "solana") {
    try {
      if (bs58.decode(txHash).length !== 64) throw new Error("Invalid Solana signature");
    } catch {
      throw new Error("Invalid Solana transaction signature");
    }
  }
  if (chain === "ethereum" || chain === "bsc" || chain === "polygon") {
    return verifyEvmPayment(chain, txHash, invoice);
  }
  if (chain === "solana") return verifySolanaPayment(txHash, invoice);
  if (chain === "tron") return verifyTronPayment(txHash, invoice);
  throw new Error("Unsupported payment network");
}

async function activateMembership(client, invoice) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))", [
    invoice.wallet_address.toLowerCase(), invoice.chain
  ]);
  const current = await client.query(
    `SELECT id, expires_at FROM community_memberships
     WHERE wallet_address = $1 AND chain = $2
     ORDER BY expires_at DESC NULLS LAST LIMIT 1 FOR UPDATE`,
    [invoice.wallet_address, invoice.chain]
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
       (wallet_address, chain, payment_status, starts_at, expires_at)
       VALUES ($1,$2,'paid',$3,$4)`,
      [invoice.wallet_address, invoice.chain, startsAt, expiresAt]
    );
  }
  return expiresAt;
}

export function registerPaymentRoutes(app) {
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
      const invoiceId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + INVOICE_MINUTES * 60000);
      const amount = amountAtomic(config.decimals);
      await pool.query(
        `INSERT INTO payment_invoices
         (id, purpose, wallet_address, chain, token_contract, receiver_address,
          amount_atomic, amount_display, token_symbol, status, expires_at)
         VALUES ($1,'community_membership',$2,$3,$4,$5,$6,$7,$8,'pending',$9)`,
        [
          invoiceId, req.walletSession.wallet_address, chain,
          config.token || config.mint, config.receiver, amount,
          MEMBERSHIP_USD, config.symbol, expiresAt
        ]
      );
      res.status(201).json({
        invoice_id: invoiceId,
        purpose: "community_membership",
        amount: MEMBERSHIP_USD,
        token: config.symbol,
        chain,
        receiver: config.receiver,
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
    if (invoice.status === "paid") return res.json({ status: "paid", expires_at: invoice.membership_expires_at });
    if (new Date(invoice.expires_at) < new Date()) return res.status(410).json({ error: "Invoice expired" });

    const txHash = ["ethereum", "bsc", "polygon", "tron"].includes(invoice.chain)
      ? submittedTxHash.toLowerCase()
      : submittedTxHash;

    try {
      const event = await verifyChainPayment(invoice.chain, txHash, invoice);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const locked = await client.query(
          "SELECT * FROM payment_invoices WHERE id=$1 AND status='pending' AND expires_at > NOW() FOR UPDATE",
          [invoice.id]
        );
        if (!locked.rows.length) throw new Error("Invoice expired or is no longer pending");

        await client.query(
          `INSERT INTO payment_events (chain, tx_hash, event_index, invoice_id, wallet_address, amount_atomic)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [invoice.chain, txHash, event.eventIndex, invoice.id, invoice.wallet_address, event.amountAtomic]
        );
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
           AND payment_status='paid' AND expires_at > NOW()
         ORDER BY expires_at DESC LIMIT 1`,
        [req.walletSession.wallet_address, req.walletSession.chain]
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
    const active = await isActiveCommunityMember(
      req.walletSession.wallet_address,
      req.walletSession.chain
    );
    if (!active) return res.status(403).json({ error: "Active CDEX Community membership required" });
    next();
  } catch (error) {
    res.status(500).json({ error: "Unable to verify Community membership" });
  }
}

export async function isActiveCommunityMember(wallet, chain) {
  const result = await pool.query(
    `SELECT EXISTS(
       SELECT 1 FROM community_memberships
       WHERE lower(wallet_address)=lower($1) AND chain=$2
         AND payment_status='paid' AND expires_at > NOW()
     ) AS active`,
    [wallet, chain]
  );
  return result.rows[0]?.active === true;
}
