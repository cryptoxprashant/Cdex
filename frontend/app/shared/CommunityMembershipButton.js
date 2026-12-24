"use client";

import { useEffect, useState } from "react";
import { connectAndAuthenticate, post } from "./CommerceOrderButton";
import { Wallet, LockKeyhole, CheckCircle2, Copy } from "lucide-react";

const MEMBERSHIP_USD = "200";
const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

export default function CommunityMembershipButton({ tokenChain, tokenAddress, onMembershipActive }) {
  const [network, setNetwork] = useState("ethereum");
  const [session, setSession] = useState("");
  const [wallet, setWallet] = useState("");
  const [membership, setMembership] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [txHash, setTxHash] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const restoreSession = () => {
      const savedSession = window.localStorage.getItem("cdex_wallet_session") || "";
      const savedWallet = window.localStorage.getItem("cdex_wallet_address") || "";
      const savedNetwork = window.localStorage.getItem("cdex_wallet_chain") || "";
      if (savedSession && savedWallet && savedNetwork) {
        setSession(savedSession);
        setWallet(savedWallet);
        setNetwork(["ethereum", "bsc", "polygon", "solana"].includes(savedNetwork) ? savedNetwork : "ethereum");
      }
    };
    const clearSession = () => {
      setSession(""); setWallet(""); setInvoice(null); setMembership(null);
      setMessage("Wallet disconnected. Reconnect to check access or create a membership invoice.");
    };
    restoreSession();
    window.addEventListener("cdex-wallet-authenticated", restoreSession);
    window.addEventListener("cdex-wallet-disconnected", clearSession);
    return () => {
      window.removeEventListener("cdex-wallet-authenticated", restoreSession);
      window.removeEventListener("cdex-wallet-disconnected", clearSession);
    };
  }, []);

  async function getAuth() {
    // Reuse the exact wallet session already authenticated by the global CDEX
    // wallet control. This avoids opening Phantom again when Trust Wallet is
    // already connected on Solana.
    const savedSession = window.localStorage.getItem("cdex_wallet_session") || "";
    const savedWallet = window.localStorage.getItem("cdex_wallet_address") || "";
    const savedNetwork = window.localStorage.getItem("cdex_wallet_chain") || "";
    if (savedSession && savedWallet && savedNetwork === network) {
      setSession(savedSession);
      setWallet(savedWallet);
      return { session: savedSession, wallet: savedWallet };
    }
    const auth = await connectAndAuthenticate(network);
    setSession(auth.session);
    setWallet(auth.wallet);
    return auth;
  }

  async function checkAccess() {
    setBusy(true); setError(""); setMessage("");
    try {
      const auth = await getAuth();
      const response = await fetch(`${API}/api/community/me?token_chain=${encodeURIComponent(tokenChain)}&token_address=${encodeURIComponent(tokenAddress)}`, {
        headers: { Authorization: `Bearer ${auth.session}` }, cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to check membership");
      setMembership(data);
      if (data.active) onMembershipActive?.();
      setMessage(data.active ? "Your membership is active for this token room." : "No active membership found for this token room.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function createInvoice() {
    setBusy(true); setError(""); setMessage(""); setInvoice(null);
    try {
      const auth = await getAuth();
      const data = await post("/api/community/invoices", { token_chain: tokenChain, token_address: tokenAddress }, auth.session);
      setInvoice(data);
      setMessage("Invoice created. Only send the exact asset and amount shown.");
    } catch (e) {
      if (/checkout is disabled|payment verification tests/i.test(e.message || "")) {
        setMessage("Wallet connected successfully, but no invoice was issued. CDEX staging payments are disabled during verification. Do not send funds.");
        setInvoice(null);
      } else {
        setError(e.message);
      }
    }
    finally { setBusy(false); }
  }

  async function verifyPayment() {
    if (!invoice?.invoice_id || !txHash.trim()) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await post(`/api/community/invoices/${invoice.invoice_id}/verify`, { tx_hash: txHash.trim() }, session);
      setMessage(data.status === "submitted_for_review" ? "Transaction submitted successfully. It is awaiting admin payment approval; Community access remains locked until approval." : data.status === "paid" ? "Payment approved. Refresh your membership status to enter the Community." : "Payment is still pending.");
      if (data.status === "paid") setInvoice(null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function copyAddress() {
    try { await navigator.clipboard.writeText(invoice.receiver); setMessage("Receiving address copied."); }
    catch { setError("Copy failed. Select and copy the receiving address manually."); }
  }

  if (membership?.active) return null;

  return <div className="panel" style={{ marginTop: 10, padding: 16 }}>
    <div className="eyebrow">COMMUNITY MEMBERSHIP</div>
    <h3><LockKeyhole size={16} style={{ verticalAlign: "middle" }}/> Community membership · {MEMBERSHIP_USD} USDT / 30 days</h3>
    <p className="muted">One membership unlocks every token's private Community chat for 30 days. Your wallet signs a login message only; it does not approve a transfer.</p>
    <label>Payment network
      <select value={network} onChange={e=>{setNetwork(e.target.value);setInvoice(null);setError("");setMessage("");}}>
        <option value="ethereum">Ethereum · USDT</option><option value="bsc">BNB Smart Chain · BSC-USD</option>
        <option value="polygon">Polygon · USDT0</option><option value="solana">Solana · USDT SPL</option>
      </select>
    </label>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
      <button className="outline-btn" type="button" disabled={busy} onClick={checkAccess}><Wallet size={14}/> {busy ? "Working…" : "Connect wallet / check access"}</button>
      <button className="wallet-btn" type="button" disabled={busy} onClick={createInvoice}><LockKeyhole size={14}/> Start 30-day membership</button>
    </div>
    {wallet && <p className="muted">Connected wallet: {wallet}</p>}
    {membership?.active && <div className="notice"><CheckCircle2 size={15}/> Active until {membership.membership?.expires_at ? new Date(membership.membership.expires_at).toLocaleString() : "expiry date unavailable"}.</div>}
    {invoice && <div className="payment-panel" style={{ marginTop: 12 }}>
      <b>Payment invoice</b>
      <div className="order-total"><span>Amount · {invoice.token}</span><strong>{invoice.amount} {invoice.token}</strong></div>
      <p className="muted">Network: {invoice.chain} · Invoice expires: {new Date(invoice.expires_at).toLocaleString()}</p>
      <p className="muted">Stablecoin contract: <code>{invoice.asset_contract}</code> · Decimals: {invoice.decimals}</p>
      <div className="wallet-address"><code>{invoice.receiver}</code><button type="button" className="copy-address" onClick={copyAddress}><Copy size={14}/> Copy</button></div>
      <label>Transaction hash / signature<input value={txHash} onChange={e=>setTxHash(e.target.value)} placeholder="Paste your payment transaction ID"/></label>
      <button type="button" className="wallet-btn" disabled={busy || !txHash.trim()} onClick={verifyPayment}>Verify payment</button>
    </div>}
    {error && <div className="notice warning" role="alert">{error}</div>}
    {message && <div className="notice" role="status">{message}</div>}
    <p className="muted" style={{ marginTop: 10 }}>Wallet connection is for sign-in only. While staging payments are disabled, this button cannot issue a payable invoice. Do not send funds until a live invoice with a fresh expiry is displayed here.</p>
  </div>;
}
