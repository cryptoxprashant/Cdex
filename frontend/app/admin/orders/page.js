"use client";

import { useCallback, useState } from "react";
import Shell from "../../shared/Shell";
import { RefreshCw, CheckCircle2, XCircle, ClipboardList } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_URL || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

export default function AdminOrdersPage() {
  const [secret, setSecret] = useState("");
  const [connected, setConnected] = useState(false);
  const [filter, setFilter] = useState("all");
  const [orders, setOrders] = useState([]);
  const [notes, setNotes] = useState({});
  const [authorization, setAuthorization] = useState({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [bannerWaitlist, setBannerWaitlist] = useState([]);
  const [bannerWaitlistLoaded, setBannerWaitlistLoaded] = useState(false);

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(API + path, {
      ...options,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}`, ...(options.headers || {}) },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }, [secret]);

  const load = useCallback(async () => {
    if (!secret) return;
    setBusy(true); setError("");
    try {
      const data = await api(`/api/admin/commerce/orders?status=${encodeURIComponent(filter)}`);
      setOrders(Array.isArray(data) ? data : []);
      setConnected(true);
    } catch (e) { setError(e.message); setConnected(false); }
    finally { setBusy(false); }
  }, [api, filter, secret]);

  async function loadBannerWaitlist() {
    setBusy(true); setError("");
    try {
      const data = await api("/api/admin/commerce/banner-waitlist");
      setBannerWaitlist(Array.isArray(data.entries) ? data.entries : []);
      setBannerWaitlistLoaded(true);
    } catch (e) { setError(e.message || "Unable to load banner waiting list."); }
    finally { setBusy(false); }
  }

  async function offerNextBannerSlot() {
    setBusy(true); setError(""); setNotice("Checking capacity and offering the next available slot…");
    try {
      const data = await api("/api/admin/commerce/banner-waitlist/offer-next", { method: "POST", body: JSON.stringify({}) });
      setNotice(`Two-hour offer created for ${data.offer.project_name} (${data.offer.contact_email}). Contact the customer before ${new Date(data.offer.offer_expires_at).toLocaleString()}.`);
      const refreshed = await api("/api/admin/commerce/banner-waitlist");
      setBannerWaitlist(Array.isArray(refreshed.entries) ? refreshed.entries : []);
      setBannerWaitlistLoaded(true);
    } catch (e) { setNotice(""); setError(e.message || "Unable to offer the next banner slot."); }
    finally { setBusy(false); }
  }

  async function testUnpaidApprovalGuard(order) {
    setBusy(true); setError(""); setNotice("Testing backend rejection for the unpaid staging fixture…");
    try {
      const response = await fetch(API + `/api/admin/commerce/orders/${encodeURIComponent(order.id)}/review?guard_test=true`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ status: "approved", authorization_verified: true }),
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 && data.guard_test === true && data.order_unchanged === true) {
        setNotice("PASS: backend returned HTTP 409 and confirmed the unpaid test order was left unchanged.");
      } else {
        setNotice("");
        setError(`Backend guard test did not pass as expected (HTTP ${response.status}): ${data.error || "Unexpected response"}`);
      }
      await load();
    } catch (e) { setNotice(""); setError(e.message || "Backend guard test failed."); }
    finally { setBusy(false); }
  }

  async function createPremiumAuthorizationFixture() {
    setBusy(true); setError(""); setNotice("Creating or reusing a synthetic paid Premium authorization fixture…");
    try {
      const result = await api("/api/admin/commerce/authorization-paid-test-fixture", { method: "POST", body: JSON.stringify({}) });
      setNotice(result.reused ? "Existing synthetic authorization fixture loaded; no payment or invoice was created." : "Synthetic paid authorization fixture created; no payment or invoice was created.");
      await load();
    } catch (e) { setNotice(""); setError(e.message || "Unable to create authorization fixture."); }
    finally { setBusy(false); }
  }

  async function testPremiumAuthorizationGuard(order) {
    setBusy(true); setError(""); setNotice("Testing the backend Premium authorization safeguard…");
    try {
      const response = await fetch(API + `/api/admin/commerce/orders/${encodeURIComponent(order.id)}/review?authorization_test=true`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ status: "approved", authorization_verified: false }),
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 && data.authorization_test === true && data.order_unchanged === true) {
        setNotice("PASS: backend returned HTTP 409 because owner/representative authorization was unverified; the synthetic order was left unchanged.");
      } else {
        setNotice("");
        setError(`Premium authorization test did not pass as expected (HTTP ${response.status}): ${data.error || "Unexpected response"}`);
      }
      await load();
    } catch (e) { setNotice(""); setError(e.message || "Premium authorization test failed."); }
    finally { setBusy(false); }
  }

  async function runCommunityAccessTest() {
    setBusy(true); setError(""); setNotice("Running staging-only Community membership access checks…");
    try {
      const result = await api("/api/admin/commerce/community-access-test", { method: "POST", body: JSON.stringify({}) });
      if (result.test_only === true && result.passed === true && result.database_rows_created === false &&
          result.invoice_created === false && result.membership_records_changed === false) {
        const summary = (result.results || []).map(item => `${item.name}: ${item.passed ? "PASS" : "FAIL"}`).join(" · ");
        setNotice(`PASS: Community access safeguards verified. ${summary}. No payments, invoices, or membership records were created or changed.`);
      } else {
        setNotice("");
        setError("Community access test did not pass all checks. Review the returned test results before proceeding.");
      }
    } catch (e) { setNotice(""); setError(e.message || "Community access test failed."); }
    finally { setBusy(false); }
  }

  async function review(order, status) {
    setBusy(true); setError("");
    setNotice(status === "approved" ? `Sending approval for order ${order.id}…` : `Saving ${status} review for order ${order.id}…`);
    try {
      const result = await api(`/api/admin/commerce/orders/${encodeURIComponent(order.id)}/review`, {
        method: "POST",
        body: JSON.stringify({ status, note: notes[order.id] ?? order.review_note ?? "", authorization_verified: authorization[order.id] === true || order.authorization_verified === true })
      });
      setNotice(`Order ${result.id} updated successfully. Review status: ${result.review_status}.`);
      await load();
    } catch (e) {
      setNotice("");
      setError(e.message || "The review request failed. Check the connection and try again.");
    } finally { setBusy(false); }
  }

  const quickFilters = [
    { value: "all", label: "All" },
    { value: "paid", label: "Paid" },
    { value: "unpaid", label: "Unpaid" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" }
  ];

  return <Shell active="admin"><div className="page-wrap">
    <div className="eyebrow">THE CDEX / CONTROL ROOM</div>
    <h1>Commerce orders</h1>
    <p className="subtitle">One simple queue for advertising, Token Booster, Premium Token Information and Community Membership. Verified payments are ready for your review; approval activates the service.</p>
    <section className="panel form-panel" style={{ maxWidth: 980, margin: "0 auto 16px" }}>
      <label>Admin API token<input type="password" autoComplete="off" value={secret} onChange={e => { setSecret(e.target.value); setConnected(false); }} placeholder="CDEX_ADMIN_TOKEN" /></label>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
        <button className="wallet-btn" disabled={!secret || busy} onClick={load}><ClipboardList size={15}/> Connect and load orders</button>
        <button className="outline-btn" onClick={() => { setSecret(""); setConnected(false); setOrders([]); }}>Sign out</button>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>The secret is kept in page memory only and is not saved in browser storage.</p>
    </section>
    {error && <div className="notice warning" role="alert">{error}</div>}
    {notice && <div className="notice" role="status" aria-live="polite">{notice}</div>}
    {connected && <>
      <section className="panel" style={{marginBottom:14}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",alignItems:"center"}}>
          <div><h2 style={{margin:0}}>Banner waiting list</h2><p className="muted">FIFO queue. An offer reserves one slot for two hours.</p></div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <button className="outline-btn" disabled={busy} onClick={loadBannerWaitlist}>Load waiting list</button>
            <button className="wallet-btn" disabled={busy} onClick={offerNextBannerSlot}>Offer next available slot · 2 hours</button>
          </div>
        </div>
        {!bannerWaitlistLoaded ? <p className="muted">Select “Load waiting list” to check for customers.</p> : bannerWaitlist.length===0 ? <p className="muted" role="status" style={{marginTop:12}}>Waiting list checked: no customers are currently waiting or holding an offer.</p> : <div style={{display:"grid",gap:8,marginTop:12}}>
          {bannerWaitlist.map(item=><div key={item.id} className="payment-panel">
            <b>{item.project_name} ({item.token_symbol || "symbol not supplied"})</b><div className="muted">{item.contact_email} · {item.product_code} · {item.status}</div>
            {item.status==="offered" && <div className="muted">Offer expires: {new Date(item.offer_expires_at).toLocaleString()}</div>}
          </div>)}
        </div>}
      </section>
      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <h2>Order queue</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <details style={{ width: "100%", marginTop: 8 }}>
              <summary className="muted" style={{ cursor: "pointer" }}>Staging diagnostics (technical tests)</summary>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                <button className="outline-btn" disabled={busy} onClick={async () => {
                  setBusy(true); setError("");
                  try { await api("/api/admin/commerce/authorization-test-fixture", { method: "POST", body: JSON.stringify({}) }); setNotice("Unpaid authorization test created or reused."); await load(); }
                  catch (e) { setError(e.message); }
                  finally { setBusy(false); }
                }}>Create unpaid authorization test</button>
                <button className="outline-btn" disabled={busy} onClick={createPremiumAuthorizationFixture}>Create paid Premium authorization test</button>
                <button className="outline-btn" disabled={busy} onClick={runCommunityAccessTest}>Run Community access test</button>
              </div>
            </details>
            <button className="wallet-btn" disabled={busy} onClick={async () => {
              setBusy(true); setError(""); setNotice("Creating or reusing the staging-only banner activation test…");
              try {
                const result = await api("/api/admin/commerce/activation-test-fixture", { method: "POST", body: JSON.stringify({}) });
                setNotice(result.reused ? "Existing pending staging banner test loaded." : "Fresh staging banner test created. Find it in the order queue and click Approve & activate.");
                await load();
              } catch (e) { setError(e.message || "Unable to create staging banner test."); setNotice(""); }
              finally { setBusy(false); }
            }}>Create banner test</button>
            <button className="outline-btn" disabled={busy} onClick={load}><RefreshCw size={14}/> Refresh</button>
          </div>
        </div>
        <div role="group" aria-label="Quick order status filters" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          {quickFilters.map(item => <button key={item.value} type="button" className={filter === item.value ? "wallet-btn" : "outline-btn"} aria-pressed={filter === item.value} disabled={busy} onClick={async () => { setFilter(item.value); setBusy(true); setError(""); try { const data = await api(`/api/admin/commerce/orders?status=${encodeURIComponent(item.value)}`); setOrders(Array.isArray(data) ? data : []); } catch (e) { setError(e.message); } finally { setBusy(false); } }}>{item.label}</button>)}
        </div>
        <p className="muted" style={{ marginTop: 8 }}>{orders.length} order{orders.length === 1 ? "" : "s"} loaded · select a status to filter instantly.</p>
        {orders.length === 0 ? <p className="muted">No orders in this filter.</p> : <div style={{ display: "grid", gap: 14, marginTop: 14 }}>
          {orders.map(order => <article className="panel" key={order.id} style={{ background: "#0b111a", border: "1px solid #263344" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div><strong>{order.product_label}</strong><div className="muted">{order.product_code} · {order.amount_usd} USDT</div><div className="muted">{order.wallet_chain} · {order.wallet_address}</div><div className="muted">Payment: {order.payment_status} · Review: {order.review_status}</div><div className="muted">Order: {order.id}</div></div>
              <span className="tier-label">{order.payment_status?.toUpperCase()}</span>
            </div>
            <details style={{ marginTop: 12, padding: 12, borderRadius: 8, background: "#101925", border: "1px solid #26384c" }}>
              <summary style={{ cursor: "pointer", fontWeight: 700 }}>Review details · transaction, wallet, artwork and submission</summary>
              <div style={{ marginTop: 12, overflowWrap: "anywhere" }}>
                {order.details?.artwork_url && <div style={{ margin: "10px 0" }}>
                  <img src={order.details.artwork_url} alt="Submitted advertising artwork" style={{ display: "block", maxWidth: "100%", maxHeight: 220, objectFit: "contain", borderRadius: 6, border: "1px solid #26384c", background: "#080f19" }} />
                  <a href={order.details.artwork_url} target="_blank" rel="noreferrer" className="text-link">Open submitted artwork ↗</a>
                </div>}
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, color: "#b7c4d3" }}>{JSON.stringify(order.details || {}, null, 2)}</pre>
                <label style={{ marginTop: 10 }}>Review note<input value={notes[order.id] ?? order.review_note ?? ""} onChange={e => setNotes(prev => ({ ...prev, [order.id]: e.target.value }))} placeholder="Optional review note" /></label>
                {order.product_code?.startsWith("premium_info_")&&<label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
                  <input type="checkbox" checked={authorization[order.id] ?? order.authorization_verified ?? false} onChange={e=>setAuthorization(prev=>({ ...prev, [order.id]: e.target.checked }))}/>
                  I independently verified the token owner or authorized representative for every token in this order.
                </label>}
              </div>
            </details>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              <button className="wallet-btn" disabled={busy || order.payment_status !== "paid"} onClick={() => review(order, "approved")}><CheckCircle2 size={14}/> {busy ? "Processing…" : "Approve & activate"}</button>
              {order.id === "b99bff0c-8d1a-4486-a6d7-1148b1209779" && order.payment_status === "unpaid" && <button className="outline-btn" disabled={busy} onClick={() => testUnpaidApprovalGuard(order)}>Test backend unpaid-approval guard</button>}
              {order.details?.premium_authorization_test_fixture === "true" && order.payment_status === "paid" && order.review_status === "pending" && <button className="outline-btn" disabled={busy} onClick={() => testPremiumAuthorizationGuard(order)}>Test Premium authorization guard</button>}
              <button className="outline-btn" disabled={busy} onClick={() => review(order, "rejected")}><XCircle size={14}/> Reject</button>
            </div>
          </article>)}
        </div>}
      </section>
    </>}
  </div></Shell>;
}
