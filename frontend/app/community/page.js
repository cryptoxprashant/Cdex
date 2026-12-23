"use client";

import { useState } from "react";
import Shell from "../shared/Shell";
import { connectAndAuthenticate, post } from "../shared/CommerceOrderButton";
import { LockKeyhole, ShieldCheck, Wallet, Copy, CheckCircle2, AlertTriangle } from "lucide-react";

const tokenNetworks = [
  ["ethereum", "Ethereum"], ["bsc", "BNB Chain"], ["solana", "Solana"], ["base", "Base"],
  ["polygon", "Polygon"], ["arbitrum", "Arbitrum"], ["avalanche", "Avalanche"],
  ["optimism", "Optimism"], ["fantom", "Sonic"], ["tron", "Tron"],
  ["robinhood", "Robinhood Chain"], ["sui", "Sui"], ["ton", "TON"], ["aptos", "Aptos"],
  ["sei", "Sei"], ["zksync", "zkSync Era"], ["linea", "Linea"], ["scroll", "Scroll"],
  ["mantle", "Mantle"], ["berachain", "Berachain"]
];
const paymentNetworks = [
  ["ethereum", "Ethereum · USDT"],
  ["bsc", "BNB Chain · BSC-USD (BEP-20)"],
  ["polygon", "Polygon · USDT (Polygon)"],
  ["solana", "Solana · USDT (SPL)"]
];

export default function Community() {
  const [tokenChain, setTokenChain] = useState("ethereum");
  const [tokenAddress, setTokenAddress] = useState("");
  const [paymentNetwork, setPaymentNetwork] = useState("ethereum");
  const [invoice, setInvoice] = useState(null);
  const [session, setSession] = useState("");
  const [txHash, setTxHash] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function createInvoice() {
    setBusy(true);
    setError("");
    setMessage("");
    setInvoice(null);
    setTxHash("");
    try {
      if (!tokenAddress.trim()) throw new Error("Enter the token contract address for the room you want to join.");
      const auth = await connectAndAuthenticate(paymentNetwork);
      setSession(auth.session);
      const result = await post("/api/community/invoices", {
        token_chain: tokenChain,
        token_address: tokenAddress.trim()
      }, auth.session);
      setInvoice(result);
      setMessage("Invoice created. Confirm the network, asset, amount and receiving address before sending.");
    } catch (e) {
      setError(e.message || "Unable to create the membership invoice.");
    } finally {
      setBusy(false);
    }
  }

  async function submitTransaction() {
    if (!invoice?.invoice_id || !session || !txHash.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await post(
        `/api/community/invoices/${invoice.invoice_id}/verify`,
        { tx_hash: txHash.trim() },
        session
      );
      setMessage(result.message || "Transaction submitted. CDEX will verify it on-chain; membership requires admin approval.");
    } catch (e) {
      setError(e.message || "Unable to submit this transaction.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Copied.");
    } catch {
      setError("Copy is unavailable. Select and copy the address manually.");
    }
  }

  return (
    <Shell active="community">
      <div className="page-wrap">
        <div className="eyebrow">COMMUNITY</div>
        <h1>CDEX Community Membership</h1>
        <p className="subtitle">Join the private discussion room for a token listed on THE CDEX. Membership access is checked by the backend for every room.</p>

        <div className="panel locked-panel">
          <div className="lock-icon"><LockKeyhole size={28}/></div>
          <h2>Private members-only community</h2>
          <p>Members can read, post and reply in token-specific rooms while their membership is active. Non-members cannot retrieve private messages.</p>
          <div className="membership-price">200 <small>USDT / 30 days</small></div>

          <div className="form-grid" style={{ marginTop: 18, textAlign: "left" }}>
            <label>Token network
              <select value={tokenChain} onChange={e => setTokenChain(e.target.value)}>
                {tokenNetworks.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label>Token contract address
              <input value={tokenAddress} onChange={e => setTokenAddress(e.target.value)} placeholder="Paste the token contract address" required/>
            </label>
            <label>Payment network
              <select value={paymentNetwork} onChange={e => setPaymentNetwork(e.target.value)}>
                {paymentNetworks.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </div>

          <button className="wallet-btn" type="button" disabled={busy || !tokenAddress.trim()} onClick={createInvoice}>
            <Wallet size={16}/> {busy ? "Connecting wallet…" : invoice ? "Create another invoice" : "Connect wallet and create invoice"}
          </button>
          <p className="muted">Your wallet signs a login message only. This does not authorize or send a token transfer.</p>

          {error && <div className="notice warning" role="alert"><AlertTriangle size={16}/> {error}</div>}
          {message && <div className="notice" role="status"><CheckCircle2 size={16}/> {message}</div>}

          {invoice && (
            <div className="payment-panel" style={{ marginTop: 16, textAlign: "left" }}>
              <div className="eyebrow">COMMUNITY MEMBERSHIP INVOICE</div>
              <div className="order-total"><span>Amount · {invoice.chain}</span><strong>{invoice.amount} {invoice.token}</strong></div>
              <p className="muted">Room: {tokenNetworks.find(([id]) => id === invoice.token_chain)?.[1] || invoice.token_chain} · {invoice.token_address}</p>
              <p className="muted">Invoice expires: {new Date(invoice.expires_at).toLocaleString()}</p>
              <p className="muted">Stablecoin contract: <code>{invoice.asset_contract}</code></p>
              <div className="wallet-address"><code>{invoice.receiver}</code></div>
              <button type="button" className="wallet-btn" onClick={() => copy(invoice.receiver)}><Copy size={15}/> Copy receiving address</button>
              <label>Transaction hash / signature
                <input value={txHash} onChange={e => setTxHash(e.target.value)} placeholder={invoice.chain === "solana" ? "Paste Solana transaction signature" : "Paste EVM transaction hash"}/>
              </label>
              <button type="button" className="wallet-btn" disabled={busy || !txHash.trim()} onClick={submitTransaction}>
                {busy ? "Submitting…" : "Submit transaction for verification"}
              </button>
              <p className="muted">CDEX checks the submitted transfer on-chain. Membership becomes active only after payment verification and admin approval.</p>
            </div>
          )}
        </div>

        <div className="panel service-card">
          <ShieldCheck/>
          <h3>Private by design</h3>
          <p>Payment confirmation and membership approval are separate. Every message request is checked against the exact token room and an active approved membership.</p>
        </div>
      </div>
    </Shell>
  );
}
