"use client";

import { useCallback, useEffect, useState } from "react";
import Shell from "../shared/Shell";
import { RefreshCw, ShieldCheck, LockKeyhole, CheckCircle2, XCircle, PauseCircle, History } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-y3zs.onrender.com").replace(/\/$/, "");

export default function AdminPage() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("pending");
  const [items, setItems] = useState([]);
  const [events, setEvents] = useState([]);
  const [note, setNote] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [authenticated, setAuthenticated] = useState(false);

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {})
      },
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
    return body;
  }, [token]);

  const loadQueue = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const rows = await request(`/api/admin/tokens?status=${encodeURIComponent(status)}`);
      setItems(Array.isArray(rows) ? rows : []);
      setAuthenticated(true);
    } catch (e) {
      setError(e.message);
      setAuthenticated(false);
    } finally {
      setBusy(false);
    }
  }, [request, status, token]);

  const loadEvents = useCallback(async () => {
    try {
      const rows = await request("/api/admin/moderation/events");
      setEvents(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setError(e.message);
    }
  }, [request]);

  useEffect(() => {
    if (authenticated) loadQueue();
  }, [authenticated, loadQueue]);

  async function decide(item, decision) {
    const key = `${item.chain}:${item.token_address}`;
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/api/admin/tokens/${encodeURIComponent(item.chain)}/${encodeURIComponent(item.token_address)}/decision`, {
        method: "POST",
        body: JSON.stringify({ status: decision, note: note[key] || "", token_name: item.token_name || "" })
      });
      setMessage(`Token review saved: ${decision}.`);
      await loadQueue();
      await loadEvents();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell active="admin">
      <div className="page-wrap">
        <div className="eyebrow">THE CDEX / CONTROL ROOM</div>
        <h1>Admin moderation</h1>
        <p><a className="text-link" href="/admin/payments">Open payment dashboard →</a> · <a className="text-link" href="/admin/orders">Open commerce order management →</a></p>
        <p className="subtitle">Private review tools. Never share your admin token or enter it on a public or untrusted device.</p>

        <section className="panel form-panel" style={{ maxWidth: 980, margin: "0 auto 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <LockKeyhole size={18} /><h2 style={{ margin: 0 }}>Admin authentication</h2>
          </div>
          <label>Admin API token
            <input type="password" autoComplete="off" value={token} onChange={e => { setToken(e.target.value); setAuthenticated(false); }} placeholder="Enter the CDEX_ADMIN_TOKEN configured on Render" />
          </label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            <button className="wallet-btn" type="button" disabled={!token || busy} onClick={() => { setAuthenticated(true); }}>
              <ShieldCheck size={15} /> Connect admin
            </button>
            <button className="outline-btn" type="button" onClick={() => { setToken(""); setAuthenticated(false); setItems([]); setEvents([]); }}>
              Clear token / sign out
            </button>
          </div>
          <p className="muted" style={{ marginTop: 10 }}>The token is held only in this page's memory and is not saved to browser storage.</p>
        </section>

        {error && <div className="notice warning" role="alert">{error}</div>}
        {message && <div className="notice" role="status">{message}</div>}

        {authenticated && <>
          <section className="panel" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div><div className="eyebrow">PROJECT APPROVAL</div><h2 style={{ margin: "4px 0" }}>Token review queue</h2></div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select aria-label="Review status" value={status} onChange={e => setStatus(e.target.value)}>
                  <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option><option value="all">All</option>
                </select>
                <button className="outline-btn" type="button" disabled={busy} onClick={loadQueue}><RefreshCw size={14}/> Refresh</button>
              </div>
            </div>
            {items.length === 0 ? <p className="muted" style={{ marginTop: 18 }}>No token submissions in this queue.</p> : <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
              {items.map(item => {
                const key = `${item.chain}:${item.token_address}`;
                return <article key={key} className="panel" style={{ background: "#0b111a", border: "1px solid #263344" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div><strong>{item.token_name || "Unnamed token"}</strong><div className="muted">{item.chain} · {item.token_address}</div><div className="muted">Submitted: {item.created_at ? new Date(item.created_at).toLocaleString() : "—"} · Status: {item.status}</div></div>
                    <span className="tier-label">{item.status?.toUpperCase()}</span>
                  </div>
                  <label style={{ marginTop: 12 }}>Review note
                    <input value={note[key] || ""} onChange={e => setNote(prev => ({ ...prev, [key]: e.target.value }))} placeholder="Optional reason or moderation note" />
                  </label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <button className="wallet-btn" type="button" disabled={busy} onClick={() => decide(item, "approved")}><CheckCircle2 size={14}/> Approve</button>
                    <button className="outline-btn" type="button" disabled={busy} onClick={() => decide(item, "rejected")}><XCircle size={14}/> Reject</button>
                    <button className="outline-btn" type="button" disabled={busy} onClick={() => decide(item, "suspended")}><PauseCircle size={14}/> Suspend</button>
                  </div>
                </article>;
              })}
            </div>}
          </section>

          <section className="panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div><div className="eyebrow">AUDIT TRAIL</div><h2 style={{ margin: "4px 0" }}><History size={17} style={{ verticalAlign: "middle" }}/> Moderation history</h2></div>
              <button className="outline-btn" type="button" onClick={loadEvents}>Load history</button>
            </div>
            {events.length === 0 ? <p className="muted">Load the audit history to view recent admin decisions.</p> : <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead><tr><th>Time</th><th>Action</th><th>Target</th><th>Note</th></tr></thead>
                <tbody>{events.map(event => <tr key={event.id}><td>{event.created_at ? new Date(event.created_at).toLocaleString() : "—"}</td><td>{event.action}</td><td>{event.target_key}</td><td>{event.note || "—"}</td></tr>)}</tbody>
              </table>
            </div>}
          </section>
        </>}
      </div>
    </Shell>
  );
}
