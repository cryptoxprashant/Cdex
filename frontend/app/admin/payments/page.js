"use client";

import { useCallback, useState } from "react";
import Shell from "../../shared/Shell";
import { RefreshCw, LockKeyhole, Search, CheckCircle2, XCircle } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const money = value => Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function AdminPaymentsPage() {
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("all");
  const [chain, setChain] = useState("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useCallback(async path => {
    const response = await fetch(API + path, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Request failed (" + response.status + ")");
    return body;
  }, [token]);

  const review = async (row, decision) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(API + "/api/admin/payments/" + encodeURIComponent(row.id) + "/review", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ status: decision }),
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Review failed");
      setNotice(body.message || ("Payment " + decision + "."));
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const query = new URLSearchParams({ status, chain, search });
      const [stats, payments] = await Promise.all([
        request("/api/admin/payments/summary"),
        request("/api/admin/payments?" + query.toString())
      ]);
      setSummary(stats); setRows(Array.isArray(payments) ? payments : []); setConnected(true);
    } catch (e) { setError(e.message); setConnected(false); }
    finally { setBusy(false); }
  }, [token, status, chain, search, request]);

  return (
    <Shell active="admin">
      <div className="page-wrap">
        <div className="eyebrow">THE CDEX / CONTROL ROOM</div>
        <h1>Payment dashboard</h1>
        <p className="subtitle">Review submitted blockchain transactions. Approval verifies the transfer on-chain; commerce services still require a separate order approval.</p>
        <section className="panel form-panel" style={{ maxWidth: 1100, margin: "0 auto 16px" }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 0 }}><LockKeyhole size={18}/> Admin authentication</h2>
          <label>Admin API token
            <input type="password" autoComplete="off" value={token} onChange={e => { setToken(e.target.value); setConnected(false); }} placeholder="Enter the configured CDEX admin token"/>
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <button className="wallet-btn" disabled={!token || busy} onClick={load}>Connect / Refresh</button>
            <button className="outline-btn" onClick={() => { setToken(""); setConnected(false); setSummary(null); setRows([]); }}>Sign out</button>
          </div>
          <p className="muted">Token stays in page memory only; it is not saved to browser storage.</p>
        </section>
        {error && <div className="notice warning" role="alert">{error}</div>}
        {notice && <div className="notice" role="status">{notice}</div>}
        {connected && <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 16 }}>
            {[
              ["Received (USDT)", "$" + money(summary?.total_received_usdt)],
              ["Paid invoices", summary?.paid_count ?? 0],
              ["Pending invoices", summary?.pending_count ?? 0],
              ["Expired invoices", summary?.expired_count ?? 0],
              ["Failed invoices", summary?.failed_count ?? 0]
            ].map(([label, value]) => <section className="panel" key={label}><div className="muted">{label}</div><strong style={{ display: "block", fontSize: 24, marginTop: 8 }}>{value}</strong></section>)}
          </div>
          <section className="panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div><div className="eyebrow">INVOICE LEDGER</div><h2 style={{ margin: "4px 0" }}>Payment records</h2></div>
              <button className="outline-btn" disabled={busy} onClick={load}><RefreshCw size={14}/> Refresh</button>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
              <select aria-label="Payment status" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="all">All statuses</option><option value="pending">Pending</option><option value="paid">Paid</option><option value="expired">Expired</option><option value="failed">Failed</option>
              </select>
              <select aria-label="Network" value={chain} onChange={e => setChain(e.target.value)}>
                <option value="all">All networks</option><option value="ethereum">Ethereum</option><option value="bsc">BNB Chain</option><option value="polygon">Polygon</option><option value="solana">Solana</option><option value="tron">Tron</option>
              </select>
              <input aria-label="Search invoices" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search invoice, wallet or transaction"/>
              <button className="wallet-btn" disabled={busy} onClick={load}><Search size={14}/> Apply</button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", minWidth: 1050 }}>
                <thead><tr><th>Created</th><th>Invoice</th><th>Purpose</th><th>Network</th><th>Amount</th><th>Wallet</th><th>Status</th><th>Transaction</th><th>Admin review</th></tr></thead>
                <tbody>{rows.map(row => <tr key={row.id}>
                  <td>{row.created_at ? new Date(row.created_at).toLocaleString() : "—"}</td>
                  <td title={row.id}>{String(row.id).slice(0, 8)}…</td>
                  <td>{row.purpose}</td><td>{row.chain}</td><td>{row.amount_display} {row.token_symbol}</td>
                  <td title={row.wallet_address}>{row.wallet_address.slice(0, 8)}…{row.wallet_address.slice(-6)}</td>
                  <td>{row.status === "pending" && new Date(row.expires_at) <= new Date() ? "expired" : row.status}</td>
                  <td title={row.tx_hash || ""}>{row.tx_hash ? row.tx_hash.slice(0, 12) + "…" : "—"}</td>
                  <td>{row.status === "pending" && row.tx_hash ? <div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button className="wallet-btn" disabled={busy} onClick={() => review(row,"approved")}><CheckCircle2 size={13}/> Approve</button><button className="outline-btn" disabled={busy} onClick={() => review(row,"rejected")}><XCircle size={13}/> Reject</button></div> : "—"}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {!rows.length && <p className="muted">No matching payment records.</p>}
            <p className="muted">Showing up to 300 recent invoices. Pending invoices past their expiry are displayed as expired; this view does not change their database status.</p>
          </section>
        </>}
        <p style={{ marginTop: 14 }}><a className="text-link" href="/admin">← Back to admin moderation</a></p>
      </div>
    </Shell>
  );
}
