"use client";

import Shell from "../shared/Shell";
import { useCallback, useEffect, useState } from "react";
import { connectAndAuthenticate } from "../shared/CommerceOrderButton";
import { Wallet, RefreshCw, ReceiptText, ExternalLink, Clock3, CheckCircle2, AlertCircle } from "lucide-react";

const API = process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-staging.onrender.com";
const CHAINS = [
  ["ethereum","Ethereum"],["bsc","BNB Chain"],["polygon","Polygon"],["avalanche","Avalanche"],["solana","Solana"]
];

function short(value) {
  if (!value) return "—";
  return value.length > 22 ? value.slice(0, 10) + "…" + value.slice(-8) : value;
}
function date(value) {
  return value ? new Date(value).toLocaleString() : "—";
}
function statusLabel(value) {
  return String(value || "pending").replaceAll("_", " ");
}

export default function MyOrders() {
  const [chain, setChain] = useState("ethereum");
  const [session, setSession] = useState("");
  const [wallet, setWallet] = useState("");
  const [orders, setOrders] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [expandedOrder, setExpandedOrder] = useState("");
  const [verifyingInvoice, setVerifyingInvoice] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [transactionInputs, setTransactionInputs] = useState({});

  const loadOrders = useCallback(async (token) => {
    setBusy(true); setError("");
    try {
      const response = await fetch(API + "/api/commerce/orders", {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to load order history.");
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setWallet(data.wallet || "");
    } catch (e) {
      setError(e.message || "Unable to load order history.");
    } finally { setBusy(false); }
  }, []);

  async function retryVerification(order, invoice) {
    const submittedHash = String(invoice.tx_hash || transactionInputs[invoice.invoice_id] || "").trim();
    if (!session || !submittedHash) { setVerificationMessage("Paste your transaction hash first."); return; }
    setVerifyingInvoice(invoice.invoice_id); setVerificationMessage(""); setError("");
    try {
      const response = await fetch(API + "/api/commerce/orders/" + order.id + "/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session },
        body: JSON.stringify({ tx_hash: submittedHash })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Verification could not be completed.");
      setVerificationMessage(data.message || "Payment verified.");
      await loadOrders(session);
    } catch (e) {
      setVerificationMessage(e.message || "Verification could not be completed.");
      await loadOrders(session);
    } finally { setVerifyingInvoice(""); }
  }

  async function connect() {
    setBusy(true); setError("");
    try {
      const auth = await connectAndAuthenticate(chain);
      setSession(auth.session);
      setWallet(auth.wallet);
      await loadOrders(auth.session);
    } catch (e) {
      setError(e.message || "Wallet connection failed.");
      setBusy(false);
    }
  }

  useEffect(() => {
    const saved = window.localStorage.getItem("cdex_wallet_session");
    const savedChain = window.localStorage.getItem("cdex_wallet_chain");
    const savedWallet = window.localStorage.getItem("cdex_wallet_address");
    if (saved && savedChain && CHAINS.some(([id]) => id === savedChain)) {
      setChain(savedChain); setSession(saved); setWallet(savedWallet || "");
      loadOrders(saved);
    }
  }, [loadOrders]);

  const visible = orders.filter(order => {
    if (filter === "all") return true;
    if (filter === "payments") return (order.invoices || []).length > 0;
    if (filter === "unpaid") return order.payment_status !== "paid";
    if (filter === "paid") return order.payment_status === "paid";
    return true;
  });

  return <Shell active="orders"><div className="page-wrap">
    <div className="eyebrow">CUSTOMER ACCOUNT / ORDER HISTORY</div>
    <h1>My Orders &amp; Payments</h1>
    <p className="subtitle">Find your advertising orders, payment invoices, transaction references and approval status in one place.</p>
    <section className="panel" style={{marginBottom:14}}>
      <div className="eyebrow">WALLET ACCOUNT</div>
      {wallet ? <p className="muted">Connected wallet: <b>{short(wallet)}</b> · Network: <b>{chain}</b></p> : <p className="muted">Connect the wallet used when placing your order to securely view its history.</p>}
      <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
        <select aria-label="Wallet network" value={chain} onChange={e=>setChain(e.target.value)} style={{minWidth:180}}>
          {CHAINS.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
        <button className="wallet-btn" type="button" disabled={busy} onClick={connect}><Wallet size={15}/>{busy ? "Loading…" : wallet ? "Reconnect / switch wallet" : "Connect wallet to view orders"}</button>
        {session && <button className="wallet-btn" type="button" disabled={busy} onClick={()=>loadOrders(session)}><RefreshCw size={15}/> Refresh</button>}
      </div>
      {error && <div className="notice warning" role="alert" style={{marginTop:12}}>{error}</div>}
    </section>
    {session && <section className="panel">
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
        <h2 style={{margin:0}}>Order history</h2>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          {["all","payments","unpaid","paid"].map(value=><button key={value} type="button" className={filter===value?"boost-option selected":"boost-option"} onClick={()=>setFilter(value)}>{value==="all"?"All orders":value==="payments"?"All payments":value==="unpaid"?"Unpaid":"Paid"}</button>)}
        </div>
      </div>
      {busy ? <p className="muted">Loading your orders…</p> : visible.length === 0 ? <div className="notice" style={{marginTop:12}}>No matching orders found for this wallet and network.</div> :
        <div style={{display:"grid",gap:12,marginTop:14}}>
          {visible.map(order=><article key={order.id} className="panel" style={{padding:14}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
              <div><div className="eyebrow">{order.product_code === "test_banner_10" ? "STAGING TEST ORDER" : "ORDER"}</div><b>{order.product_label}</b><div className="muted" style={{fontSize:12}}>Order ID: {order.id}</div><div className="muted" style={{fontSize:12}}>Created: {date(order.created_at)}</div></div>
              <div style={{textAlign:"right"}}><b>{order.amount_usd} USDT</b><div className="muted">Payment: {statusLabel(order.payment_status)}</div><div className="muted">Review: {statusLabel(order.review_status)}</div><button type="button" className="wallet-btn" style={{marginTop:8}} aria-expanded={expandedOrder===order.id} onClick={()=>setExpandedOrder(current=>current===order.id?"":order.id)}>{expandedOrder===order.id?"Hide details":"View order details"}</button></div>
            </div>
            {expandedOrder===order.id && ((order.invoices || []).length > 0 ? <div style={{display:"grid",gap:8,marginTop:12}}>
              {order.invoices.map(invoice=><div key={invoice.invoice_id} className="payment-panel">
                <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><b><ReceiptText size={14} style={{verticalAlign:"middle"}}/> Payment · {invoice.chain} · {invoice.amount_display} {invoice.token_symbol}</b><span className="muted">{statusLabel(invoice.status)}</span></div>
                <div className="muted" style={{fontSize:12}}>Invoice: {invoice.invoice_id}</div>
                {invoice.tx_hash ? <div className="muted" style={{fontSize:12,overflowWrap:"anywhere"}}>Transaction: {invoice.tx_hash}</div> : <div className="muted" style={{fontSize:12}}>Transaction not submitted yet</div>}
                <div className="muted" style={{fontSize:12}}>Invoice created: {date(invoice.created_at)} · Expires: {date(invoice.expires_at)}</div>
                {invoice.tx_hash && <a className="muted" href={invoice.chain==="solana" ? "https://solscan.io/tx/"+invoice.tx_hash : invoice.chain==="ethereum" ? "https://etherscan.io/tx/"+invoice.tx_hash : invoice.chain==="bsc" ? "https://bscscan.com/tx/"+invoice.tx_hash : invoice.chain==="polygon" ? "https://polygonscan.com/tx/"+invoice.tx_hash : invoice.chain==="avalanche" ? "https://snowtrace.io/tx/"+invoice.tx_hash : "#"} target="_blank" rel="noreferrer">View transaction <ExternalLink size={12}/></a>}
                {invoice.status !== "paid" && <div style={{display:"grid",gap:8,marginTop:10}}><label style={{display:"grid",gap:5,fontSize:12}}>Transaction hash / signature<input value={transactionInputs[invoice.invoice_id] ?? invoice.tx_hash ?? ""} onChange={e=>setTransactionInputs(current=>({...current,[invoice.invoice_id]:e.target.value}))} placeholder={invoice.chain==="ethereum" ? "0x…" : "Paste transaction hash or signature"} style={{width:"100%"}} /></label><button className="wallet-btn" type="button" disabled={!!verifyingInvoice || !(invoice.tx_hash || transactionInputs[invoice.invoice_id]?.trim())} onClick={()=>retryVerification(order,invoice)}>{verifyingInvoice===invoice.invoice_id ? "Verifying…" : invoice.tx_hash ? "Retry payment verification" : "Submit transaction for verification"}</button></div>}
              </div>)}
            </div> : <p className="muted" style={{marginTop:12}}>No payment invoice has been issued for this order.</p>)}
          </article>)}
        </div>}
      {verificationMessage && <div className="notice" role="status" style={{marginTop:12}}>{verificationMessage}</div>}
      <p className="muted" style={{marginTop:14,fontSize:12}}>Only orders belonging to the connected wallet and selected network are shown. Payment status is separate from admin review and publication approval.</p>
    </section>}
  </div></Shell>;
}
