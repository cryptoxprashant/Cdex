"use client";

import { useEffect, useRef, useState } from "react";
import { connectAndAuthenticate, post } from "./CommerceOrderButton";
import { MessageCircle, RefreshCw, Send, Reply, Wallet } from "lucide-react";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");
const chronological = rows => [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || Number(a.id) - Number(b.id));

export default function TokenCommunityChat({ tokenChain, tokenAddress, onAccessGranted }) {
  const [paymentNetwork, setPaymentNetwork] = useState("ethereum");
  const [session, setSession] = useState("");
  const [wallet, setWallet] = useState("");
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const [nickname, setNickname] = useState("");
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [editingNickname, setEditingNickname] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, editingNickname]);

  // Reuse the signed wallet session across token-room changes.
  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      const savedSession = window.localStorage.getItem("cdex_wallet_session") || "";
      const savedWallet = window.localStorage.getItem("cdex_wallet_address") || "";
      if (!savedSession || !savedWallet) {
        setSession(""); setWallet(""); setConnected(false); setMessages([]); setNickname(""); setNicknameDraft(""); setEditingNickname(false);
        return;
      }
      setSession(savedSession); setWallet(savedWallet); setBusy(true); setError("");
      try {
        const url = API + "/api/community/" + encodeURIComponent(tokenChain) + "/" + encodeURIComponent(tokenAddress) + "/messages?limit=50";
        const response = await fetch(url, { headers: { Authorization: "Bearer " + savedSession }, cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Private community access denied");
        if (cancelled) return;
        const profileResponse = await fetch(API + "/api/community/profile", { headers: { Authorization: "Bearer " + savedSession }, cache: "no-store" });
        const profile = await profileResponse.json().catch(() => ({}));
        if (!profileResponse.ok) throw new Error(profile.error || "Unable to load your chat nickname");
        setMessages(chronological(Array.isArray(data) ? data : [])); setConnected(true); setNickname(profile.nickname || ""); setNicknameDraft(profile.nickname || ""); setEditingNickname(!profile.nickname); onAccessGranted?.();
      } catch (e) {
        if (cancelled) return;
        setConnected(false); setMessages([]); setError(e.message || "Wallet session expired. Reconnect to continue.");
        if (/session expired|session required|invalid/i.test(e.message || "")) {
          window.localStorage.removeItem("cdex_wallet_session");
          window.localStorage.removeItem("cdex_wallet_address");
          setSession(""); setWallet("");
        }
      } finally { if (!cancelled) setBusy(false); }
    }
    restoreSession();
    return () => { cancelled = true; };
  }, [tokenChain, tokenAddress]);

  useEffect(() => {
    const clearSession = () => {
      // WalletConnectButton performs and awaits the server-side revocation.
      // This listener only clears the chat UI after the logout has been confirmed.
      setSession(""); setWallet(""); setConnected(false); setMessages([]);
      setError("Wallet disconnected. Community access has been closed.");
    };
    window.addEventListener("cdex-wallet-disconnected", clearSession);
    return () => window.removeEventListener("cdex-wallet-disconnected", clearSession);
  }, [session]);

  // Detect server-side revocation and refresh room messages in every open browser.
  // This makes cross-browser disconnects and new messages visible without manual refresh.
  useEffect(() => {
    if (!session || !connected) return;
    let stopped = false;
    const syncCommunity = async () => {
      try {
        const response = await fetch(API + "/api/community/" + encodeURIComponent(tokenChain) + "/" + encodeURIComponent(tokenAddress) + "/messages?limit=50", {
          headers: { Authorization: "Bearer " + session },
          cache: "no-store"
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) {
          if (!stopped) {
            setSession(""); setWallet(""); setConnected(false); setMessages([]);
            setError(response.status === 401
              ? "Wallet disconnected in another browser. Community access has ended."
              : "Community membership is no longer active.");
          }
          return;
        }
        if (!response.ok) return;
        if (!stopped) setMessages(Array.isArray(data) ? data : []);
      } catch {}
    };
    const timer = window.setInterval(syncCommunity, 3000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [session, connected, tokenChain, tokenAddress]);

  async function signIn() {
    const auth = await connectAndAuthenticate(paymentNetwork);
    setSession(auth.session);
    setWallet(auth.wallet);
    return auth;
  }

  async function loadMessages(auth = null) {
    const activeSession = auth?.session || session;
    if (!activeSession) throw new Error("Connect your wallet first.");
    const response = await fetch(`${API}/api/community/${encodeURIComponent(tokenChain)}/${encodeURIComponent(tokenAddress)}/messages?limit=50`, {
      headers: { Authorization: `Bearer ${activeSession}` }, cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Private community access denied");
    setMessages(Array.isArray(data) ? data : []);
    const profileResponse = await fetch(API + "/api/community/profile", { headers: { Authorization: `Bearer ${activeSession}` }, cache: "no-store" });
    const profile = await profileResponse.json().catch(() => ({}));
    if (!profileResponse.ok) throw new Error(profile.error || "Unable to load your chat nickname");
    setNickname(profile.nickname || ""); setNicknameDraft(profile.nickname || ""); setEditingNickname(!profile.nickname);
    setConnected(true);
    onAccessGranted?.();
  }

  async function connectAndLoad() {
    setBusy(true); setError("");
    try {
      const auth = await signIn();
      await loadMessages(auth);
    } catch (e) {
      setConnected(false);
      setMessages([]);
      setError(e.message);
    } finally { setBusy(false); }
  }

  async function refresh() {
    setBusy(true); setError("");
    try { await loadMessages(); }
    catch (e) { setError(e.message); setConnected(false); setMessages([]); }
    finally { setBusy(false); }
  }

  async function saveNickname() {
    const value = nicknameDraft.trim().replace(/\s+/g, " ");
    if (value.length < 2 || value.length > 24) { setError("Choose a nickname between 2 and 24 characters."); return; }
    setProfileBusy(true); setError("");
    try {
      const response = await fetch(API + "/api/community/profile", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session }, body: JSON.stringify({ nickname: value }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to save nickname");
      setNickname(data.nickname); setNicknameDraft(data.nickname); setEditingNickname(false);
    } catch (e) { setError(e.message); } finally { setProfileBusy(false); }
  }

  async function sendMessage() {
    const text = body.trim();
    if (!text || !session || !nickname || editingNickname) return;
    setBusy(true); setError("");
    try {
      const created = await post(`/api/community/${encodeURIComponent(tokenChain)}/${encodeURIComponent(tokenAddress)}/messages`, {
        body: text, reply_to_id: replyTo?.id || null
      }, session);
      // Append in place so sending never navigates or resets the chat.
      setMessages(current => [...current, created]);
      setBody("");
      setReplyTo(null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <section className="panel chat-panel cdex-expanded-community-chat" style={{ marginTop: 10, minHeight: 620, padding: 18, width: "100%", display: "flex", flexDirection: "column" }}>
    <div className="eyebrow">MEMBERS AREA</div>
    <h2><MessageCircle size={18} style={{ verticalAlign: "middle" }}/> Token Community</h2>
    <p className="muted">Private member group chat</p>
    {!connected ? <>
      <label>Wallet network<select value={paymentNetwork} onChange={e=>setPaymentNetwork(e.target.value)}>
        <option value="ethereum">Ethereum</option><option value="bsc">BNB Smart Chain</option>
        <option value="polygon">Polygon</option><option value="solana">Solana</option><option value="avalanche">Avalanche C-Chain</option>
      </select></label>
      <button className="wallet-btn" type="button" disabled={busy} onClick={connectAndLoad}><Wallet size={14}/> {busy ? "Checking membership…" : "Connect wallet and open private chat"}</button>
    </> : <>
      {editingNickname ? <div className="community-nickname-setup"><strong>Choose your chat nickname</strong><p className="muted">Other members see this name instead of your wallet address. You can change it anytime.</p><input value={nicknameDraft} onChange={e=>setNicknameDraft(e.target.value)} maxLength={24} placeholder="Enter nickname (2–24 characters)"/><button className="wallet-btn" type="button" disabled={profileBusy} onClick={saveNickname}>{profileBusy ? "Saving…" : "Save nickname and enter chat"}</button></div> : <div className="community-chat-toolbar"><span className="community-current-name">{nickname}</span><button className="outline-btn" type="button" onClick={()=>setEditingNickname(true)}>Change nickname</button><button className="outline-btn" type="button" disabled={busy} onClick={refresh}><RefreshCw size={14}/> Refresh</button></div>}
      {!editingNickname && <div className="chat-messages cdex-whatsapp-chat" style={{ display: "flex", flexDirection: "column", gap: 0, height: 420, minHeight: 300, maxHeight: 520, overflowY: "auto", padding: "10px", background: "#08131b", border: "1px solid #203247", borderRadius: 8 }}>
        {messages.length === 0 ? <p className="muted">No messages yet. Start the conversation.</p> : messages.map(message => <article key={message.id} className="chat-message-item" style={{ background: "transparent", padding: "12px 4px", borderRadius: 0, borderBottom: "1px solid #203247" }}>
          <div className="cdex-chat-message-head"><strong>{message.nickname || "CDEX Member"}</strong><time>{new Date(message.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></div>
          {message.reply_to_id && <div className="muted">Reply to message #{message.reply_to_id}</div>}
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.body}</p>
          <button className="outline-btn" type="button" onClick={() => setReplyTo({ id: message.id, body: message.body })}><Reply size={13}/> Reply</button>
        </article>)}
        <div ref={messagesEndRef}/>
      </div>}
      {!editingNickname && replyTo && <div className="notice">Replying to message #{replyTo.id}: {replyTo.body.slice(0,100)} <button type="button" className="outline-btn" onClick={() => setReplyTo(null)}>Cancel</button></div>}
      {!editingNickname && <div className="cdex-chat-composer"><textarea rows={2} maxLength={2000} value={body} onChange={e=>setBody(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();if(!busy&&body.trim())sendMessage();}}} placeholder="Message group… (Enter to send, Shift+Enter for new line)"/> <button className="wallet-btn" type="button" disabled={busy || !body.trim()} onClick={sendMessage}><Send size={14}/></button></div>}
    </>}
    {error && <div className="notice warning" role="alert">{error}</div>}
    
  </section>;
}
