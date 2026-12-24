import { beginPaymentTransaction, claimPaymentTransaction, recordVerifiedPayment, paymentTransactionId } from "./payment-ownership.js";
import { JsonRpcProvider, Interface, getAddress, id } from "ethers";
import { Connection, PublicKey } from "@solana/web3.js";
import { pool } from "./db.js";
import { PAYMENT_CHAINS } from "./payment-config.js";
import { verifyChainPayment, activateMembership, PRE_INVOICE_GRACE_MS } from "./payments.js";

const TRANSFER_TOPIC = id("Transfer(address,address,uint256)");
const TRANSFER_ABI = new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
const POLL_MS = 15000;
let busy = false;

function addressTopic(address) {
  return "0x" + getAddress(address).slice(2).toLowerCase().padStart(64, "0");
}

async function evmCandidates(chain) {
  const c = PAYMENT_CHAINS[chain];
  const rpc = c.rpc();
  if (!rpc) return [];
  const provider = new JsonRpcProvider(rpc);
  const latest = await provider.getBlockNumber();
  const logs = await provider.getLogs({
    address: c.token,
    topics: [TRANSFER_TOPIC, null, addressTopic(c.receiver)],
    fromBlock: Math.max(0, latest - 2200),
    toBlock: latest
  });
  return [...new Set(logs.map(log => log.transactionHash))];
}

async function solanaCandidates(earliestInvoiceTime) {
  const c = PAYMENT_CHAINS.solana;
  const connection = new Connection(c.rpc(), "confirmed");
  const owner = new PublicKey(c.receiver);
  const mint = new PublicKey(c.mint);
  const tokenAccounts = await connection.getTokenAccountsByOwner(owner, { mint });
  const signatures = [];
  const earliestBlockTime = Math.floor((new Date(earliestInvoiceTime).getTime() - PRE_INVOICE_GRACE_MS) / 1000);
  const pageSize = 1000;
  const maxPagesPerAccount = 20;

  for (const account of tokenAccounts.value) {
    let before;
    for (let page = 0; page < maxPagesPerAccount; page++) {
      const options = { limit: pageSize, ...(before ? { before } : {}) };
      const rows = await connection.getSignaturesForAddress(account.pubkey, options);
      if (!rows.length) break;
      signatures.push(...rows.filter(row => !row.err).map(row => row.signature));
      const oldest = rows[rows.length - 1];
      if (oldest.blockTime !== null && oldest.blockTime < earliestBlockTime) break;
      before = oldest.signature;
      if (rows.length < pageSize) break;
    }
  }
  return [...new Set(signatures)];
}

async function tronCandidates() {
  const c = PAYMENT_CHAINS.tron;
  const base = c.rpc().replace(/\/$/, "");
  const url = new URL(base + "/v1/accounts/" + encodeURIComponent(c.receiver) + "/transactions/trc20");
  url.searchParams.set("only_confirmed", "true");
  url.searchParams.set("limit", "100");
  url.searchParams.set("order_by", "block_timestamp,desc");
  url.searchParams.set("contract_address", c.token);
  const headers = { accept: "application/json" };
  if (process.env.TRONGRID_API_KEY) headers["TRON-PRO-API-KEY"] = process.env.TRONGRID_API_KEY;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("TronGrid HTTP " + response.status);
  const body = await response.json();
  return [...new Set((body.data || []).filter(x =>
    x.to === c.receiver && x.token_info?.address === c.token
  ).map(x => x.transaction_id))];
}

export async function processInvoice(invoice, txHashes, { database = pool, verify = verifyChainPayment, activate = activateMembership } = {}) {
  for (const candidateHash of txHashes) {
    const txHash = paymentTransactionId(invoice.chain, candidateHash);
    if (invoice.status !== "pending") return false;
    if (invoice.purpose !== "community_membership" && invoice.tx_hash && paymentTransactionId(invoice.chain, invoice.tx_hash) !== txHash) continue;
    try {
      const config = PAYMENT_CHAINS[invoice.chain];
      const toleranceAtomic = ["commerce_order", "community_membership"].includes(invoice.purpose)
        ? 5n * (10n ** BigInt(config.decimals - 2))
        : 0n;
      const event = await verify(invoice.chain, txHash, invoice, toleranceAtomic);
      const client = await database.connect();
      try {
        await beginPaymentTransaction(client);
        const locked = await client.query(
          "SELECT *, expires_at > NOW() AS unexpired FROM payment_invoices WHERE id=$1 FOR UPDATE",
          [invoice.id]
        );
        if (!locked.rows.length) {
          await client.query("ROLLBACK");
          return false;
        }
        const current = locked.rows[0];
        const hash = await claimPaymentTransaction(client, current, txHash);
        if (current.status === "paid") {
          if (!current.tx_hash) throw new Error("Paid invoice requires reconciliation");
          await client.query("COMMIT");
          return true;
        }
        if (current.status !== "pending" || !current.unexpired) throw new Error("Invoice expired or is no longer pending");
        // Reloaded row is authoritative: never credit a stale candidate snapshot.
        // Reject if payment-critical fields changed while the RPC ran.
        for (const field of ["chain", "wallet_address", "token_contract", "receiver_address", "amount_atomic", "purpose", "commerce_order_id", "token_chain", "token_address"]) {
          if (String(current[field] ?? "") !== String(invoice[field] ?? "")) throw new Error("Invoice changed during verification");
        }
        for (const field of ["created_at", "expires_at"]) {
          if (new Date(current[field]).getTime() !== new Date(invoice[field]).getTime()) throw new Error("Invoice changed during verification");
        }
        await recordVerifiedPayment(client, current, hash, event);
        if (invoice.purpose === "community_membership") {
          const membershipExpiresAt = await activate(client, locked.rows[0]);
          await client.query(
            "UPDATE payment_invoices SET status='paid',tx_hash=$2,paid_at=NOW(),membership_expires_at=$3 WHERE id=$1",
            [invoice.id, txHash, membershipExpiresAt]
          );
        } else if (invoice.purpose === "commerce_order" && invoice.commerce_order_id) {
          await client.query(
            "UPDATE payment_invoices SET status='paid',tx_hash=$2,paid_at=NOW() WHERE id=$1",
            [invoice.id, txHash]
          );
          const order = await client.query(
            "UPDATE commerce_orders SET payment_status='paid',paid_at=NOW(),updated_at=NOW() WHERE id=$1 AND payment_status='unpaid' RETURNING id",
            [invoice.commerce_order_id]
          );
          if (order.rows.length !== 1) throw new Error("Order cannot accept another payment");
        } else {
          throw new Error("Unsupported payment invoice purpose");
        }
        await client.query("COMMIT");
        console.info("[CDEX auto-payment] verified payment recorded", invoice.chain);
        return true;
      } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") return false;
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      // Most receiver transfers are unrelated to the current invoice. Only log
      // provider/network errors; exact invoice mismatches are expected.
      if (/RPC|HTTP|timeout|network|fetch/i.test(error.message)) {
        console.warn("[CDEX auto-payment] provider verification unavailable", invoice.chain);
      }
    }
  }
  return false;
}

export async function runAutomaticPaymentMonitor() {
  if (busy || process.env.CDEX_PAYMENTS_ENABLED !== "true" || process.env.CDEX_PAYMENT_APPROVAL_MODE !== "automatic") return;
  busy = true;
  try {
    const pending = await pool.query(
      "SELECT i.* FROM payment_invoices i WHERE i.status='pending' AND i.expires_at > NOW() ORDER BY i.created_at ASC LIMIT 100"
    );
    if (!pending.rows.length) return;
    const chains = [...new Set(pending.rows.map(row => row.chain))];
    const earliestSolanaInvoice = pending.rows
      .filter(row => row.chain === "solana")
      .reduce((earliest, row) => !earliest || new Date(row.created_at) < new Date(earliest) ? row.created_at : earliest, null);
    const candidates = {};
    for (const chain of chains) {
      try {
        if (["ethereum", "bsc", "polygon"].includes(chain)) candidates[chain] = await evmCandidates(chain);
        else if (chain === "solana") candidates[chain] = await solanaCandidates(earliestSolanaInvoice);
        else if (chain === "tron") candidates[chain] = await tronCandidates();
      } catch (error) {
        console.error("[CDEX auto-payment scan] provider unavailable", chain);
        candidates[chain] = [];
      }
    }
    for (const invoice of pending.rows) {
      await processInvoice(invoice, candidates[invoice.chain] || []);
    }
  } catch (error) {
    console.error("[CDEX auto-payment monitor] cycle failed");
  } finally {
    busy = false;
  }
}

export function startAutomaticPaymentMonitor() {
  runAutomaticPaymentMonitor();
  const timer = setInterval(runAutomaticPaymentMonitor, POLL_MS);
  timer.unref?.();
}
