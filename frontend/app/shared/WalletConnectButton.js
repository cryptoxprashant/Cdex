"use client";

import { useEffect, useMemo, useState } from "react";
import { Wallet, X, ShieldCheck, LoaderCircle, ChevronDown, LogOut, Network } from "lucide-react";
import { connectAndAuthenticate } from "./CommerceOrderButton";

const API = (process.env.NEXT_PUBLIC_CDEX_API_BASE || "https://cdex-backend-staging.onrender.com").replace(/\/$/, "");

const NETWORKS = [
  { id: "ethereum", label: "Ethereum", kind: "evm", chainId: "0x1" },
  { id: "bsc", label: "BNB Chain", kind: "evm", chainId: "0x38" },
  { id: "polygon", label: "Polygon", kind: "evm", chainId: "0x89" },
  { id: "solana", label: "Solana", kind: "solana" }
];

function detectInjected() {
  if (typeof window === "undefined") return [];
  const found = [];
  const add = (name, provider, kind = "evm", icon = "") => {
    if (!provider?.request && !(kind === "solana" && provider?.connect)) return;
    if (found.some(item => item.provider === provider)) return;
    found.push({ name, provider, kind, icon });
  };
  const eth = window.ethereum;
  if (Array.isArray(eth?.providers)) {
    for (const provider of eth.providers) {
      const name = provider.isMetaMask ? "MetaMask" : provider.isTrust ? "Trust Wallet" : provider.isCoinbaseWallet ? "Coinbase Wallet" : provider.isRabby ? "Rabby" : provider.isOkxWallet ? "OKX Wallet" : "EVM Wallet";
      add(name, provider);
    }
  } else if (eth) {
    const name = eth.isMetaMask ? "MetaMask" : eth.isTrust ? "Trust Wallet" : eth.isCoinbaseWallet ? "Coinbase Wallet" : eth.isRabby ? "Rabby" : eth.isOkxWallet ? "OKX Wallet" : "Browser EVM Wallet";
    add(name, eth);
  }
  add("Trust Wallet", window.trustwallet?.ethereum || window.trustwallet);
  add("Phantom", window.phantom?.ethereum);
  add("Coinbase Wallet", window.coinbaseWalletExtension);
  add("Rabby", window.rabby);
  add("OKX Wallet", window.okxwallet);
  // Trust Wallet exposes its Solana extension provider separately from its EVM provider.
  // Detect it explicitly before the generic window.solana fallback (which is often Phantom).
  const trustSolana = window.trustwallet?.solana
    || (window.solana?.isTrust ? window.solana : null);
  if (trustSolana?.connect) add("Trust Wallet", trustSolana, "solana");

  const phantom = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
  if (phantom?.connect) add("Phantom", phantom, "solana");
  return found;
}

function shortAddress(value) {
  return value && value.length > 13 ? value.slice(0, 6) + "…" + value.slice(-4) : value || "";
}

export default function WalletConnectButton() {
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [providers, setProviders] = useState([]);
  const [chain, setChain] = useState("ethereum");
  const [busy, setBusy] = useState("");
  const [connected, setConnected] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const wallet = window.localStorage.getItem("cdex_wallet_address");
      const savedChain = window.localStorage.getItem("cdex_wallet_chain");
      const session = window.localStorage.getItem("cdex_wallet_session");
      if (wallet && savedChain && session && NETWORKS.some(item => item.id === savedChain)) {
        setConnected({ wallet, chain: savedChain, name: savedChain === "solana" ? "Phantom" : "Connected wallet" });
        setChain(savedChain);
      }
    } catch {}
    const sync = () => {
      const wallet = window.localStorage.getItem("cdex_wallet_address");
      const savedChain = window.localStorage.getItem("cdex_wallet_chain");
      const session = window.localStorage.getItem("cdex_wallet_session");
      if (wallet && savedChain && session) {
        setConnected({ wallet, chain: savedChain, name: savedChain === "solana" ? "Phantom" : "Connected wallet" });
        setChain(savedChain);
      } else {
        setConnected(null);
      }
    };
    window.addEventListener("cdex-wallet-authenticated", sync);
    const announce = event => {
      const detail = event?.detail;
      if (!detail?.provider) return;
      setProviders(current => current.some(item => item.info?.uuid === detail.info?.uuid)
        ? current
        : [...current, { name: detail.info?.name || "EVM Wallet", icon: detail.info?.icon || "", provider: detail.provider, kind: "evm", info: detail.info }]);
    };
    window.addEventListener("eip6963:announceProvider", announce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setProviders(detectInjected());
    return () => {
      window.removeEventListener("cdex-wallet-authenticated", sync);
      window.removeEventListener("eip6963:announceProvider", announce);
    };
  }, []);

  useEffect(() => {
    if (!connected) return;
    const provider = detectInjected().find(item => item.kind === (connected.chain === "solana" ? "solana" : "evm") && (connected.name === "Phantom" ? item.name === "Phantom" : true))?.provider;
    if (!provider?.on) return;
    const clearIfChanged = () => {
      try {
        window.localStorage.removeItem("cdex_wallet_session");
        window.localStorage.removeItem("cdex_wallet_address");
        window.localStorage.removeItem("cdex_wallet_chain");
      } catch {}
      setConnected(null);
      setError("Wallet account or network changed. Reconnect to refresh your secure CDEX session.");
    };
    // Account changes invalidate the authenticated wallet session. A chainChanged
    // event is expected during an intentional network switch and must not be treated
    // as a wallet disconnect; switchNetwork() refreshes the chain-specific session.
    provider.on("accountsChanged", clearIfChanged);
    return () => {
      provider.removeListener?.("accountsChanged", clearIfChanged);
    };
  }, [connected?.wallet, connected?.chain, connected?.name]);

  const available = useMemo(() => providers.filter(item => chain === "solana" ? item.kind === "solana" : item.kind === "evm"), [providers, chain]);
  const activeNetwork = NETWORKS.find(item => item.id === (connected?.chain || chain)) || NETWORKS[0];

  async function connect(item) {
    setBusy(item.name);
    setError("");
    try {
      const auth = await connectAndAuthenticate(chain, item.provider);
      setConnected({ wallet: auth.wallet, name: item.name, chain });
      setOpen(false);
      setMenuOpen(false);
    } catch (e) {
      setError(e?.message || "Wallet connection failed.");
    } finally {
      setBusy("");
    }
  }

  async function switchNetwork(nextChain) {
    setError("");
    const target = NETWORKS.find(item => item.id === nextChain);
    if (!target) return;
    if (!connected) {
      setChain(nextChain);
      return;
    }
    if (target.kind !== (connected.chain === "solana" ? "solana" : "evm")) {
      try { window.localStorage.removeItem("cdex_wallet_session"); window.localStorage.removeItem("cdex_wallet_address"); window.localStorage.removeItem("cdex_wallet_chain"); } catch {}
      setConnected(null);
      setChain(nextChain);
      setOpen(true);
      setError("Choose a compatible wallet for the selected network and reconnect to create a network-specific session.");
      return;
    }
    try {
      const provider = detectInjected().find(item => item.kind === target.kind && (connected.name !== "Phantom" || item.name === "Phantom"))?.provider;
      if (!provider) throw new Error("The connected wallet provider is not available. Reconnect your wallet.");
      if (target.kind === "evm") {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: target.chainId }] });
      }
      const auth = await connectAndAuthenticate(nextChain, provider);
      setConnected({ wallet: auth.wallet, name: connected.name, chain: nextChain });
      setChain(nextChain);
    } catch (e) {
      setError(e?.message || "Unable to switch network.");
    }
  }

  async function disconnect() {
    const item = detectInjected().find(entry => entry.kind === (connected?.chain === "solana" ? "solana" : "evm") && (connected?.name !== "Phantom" || entry.name === "Phantom"));
    // Revoke the authenticated CDEX session before clearing the only local copy.
    // The backend revokes every active session for this wallet/network across browsers.
    const session = window.localStorage.getItem("cdex_wallet_session") || "";
    if (session) {
      try {
        const response = await fetch(API + "/api/community/logout", {
          method: "POST",
          headers: { Authorization: "Bearer " + session },
          cache: "no-store"
        });
        if (!response.ok) throw new Error("CDEX could not confirm wallet logout. Please retry.");
      } catch (e) {
        setError(e?.message || "Unable to complete secure CDEX logout.");
        return;
      }
    }
    try {
      if (item?.kind === "solana") await item.provider.disconnect?.();
    } catch {}
    try {
      window.localStorage.removeItem("cdex_wallet_session");
      window.localStorage.removeItem("cdex_wallet_address");
      window.localStorage.removeItem("cdex_wallet_chain");
    } catch {}
    setConnected(null);
    setMenuOpen(false);
    setError("");
    window.dispatchEvent(new Event("cdex-wallet-disconnected"));
  }

  return <>
    <div style={{ position: "relative" }}>
      {connected ? <button type="button" className="wallet-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>
        <Wallet size={15}/> {shortAddress(connected.wallet)} <ChevronDown size={13}/>
      </button> : <button type="button" className="wallet-btn" onClick={() => { setOpen(true); setError(""); }}>
        <Wallet size={15}/> Connect Wallet
      </button>}
      {menuOpen && connected && <div role="dialog" aria-label="Wallet controls" style={{ position: "absolute", right: 0, top: "calc(100% + 8px)", zIndex: 10001, width: 270, padding: 14, borderRadius: 12, background: "#111821", border: "1px solid #344456", color: "#eef2f7", boxShadow: "0 16px 48px rgba(0,0,0,.45)" }}>
        <div style={{ fontSize: 11, color: "#9aaabd", marginBottom: 5 }}>CONNECTED WALLET</div>
        <div style={{ fontWeight: 650, overflowWrap: "anywhere" }}>{connected.name}</div>
        <div style={{ fontSize: 12, color: "#aab6c5", margin: "5px 0 12px" }}>{connected.wallet}</div>
        <label style={{ display: "block", fontSize: 12, color: "#b7c3d1" }}>Network
          <select value={connected.chain} onChange={e => switchNetwork(e.target.value)} style={{ display: "block", width: "100%", marginTop: 6, padding: 9, color: "#eef2f7", background: "#0b1118", border: "1px solid #344456", borderRadius: 8 }}>
            {NETWORKS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={disconnect} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", marginTop: 12, padding: 9, borderRadius: 8, border: "1px solid #684448", background: "#281b20", color: "#ffb0aa", cursor: "pointer" }}><LogOut size={14}/> Disconnect wallet</button>
      </div>}
    </div>
    {open && <div role="presentation" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,.72)", display: "grid", placeItems: "center", padding: 18 }}>
      <section role="dialog" aria-modal="true" aria-label="Connect a wallet" style={{ width: "min(440px,100%)", background: "#111821", color: "#eef2f7", border: "1px solid #2b3948", borderRadius: 16, padding: 22, boxShadow: "0 24px 80px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div><div style={{ fontSize: 11, letterSpacing: 2, color: "#9aaabd" }}>THE CDEX</div><h2 style={{ margin: "5px 0 0", fontSize: 22 }}>Connect a wallet</h2></div>
          <button type="button" aria-label="Close wallet dialog" onClick={() => setOpen(false)} style={{ background: "transparent", border: 0, color: "inherit", cursor: "pointer" }}><X size={20}/></button>
        </div>
        <p style={{ color: "#aab6c5", fontSize: 13, lineHeight: 1.5 }}>Choose your wallet and network. CDEX requests a login-message signature only; it does not request a token transfer.</p>
        <label style={{ display: "block", margin: "16px 0 12px", fontSize: 12, color: "#b7c3d1" }}>Wallet network
          <select value={chain} onChange={e => setChain(e.target.value)} style={{ display: "block", width: "100%", marginTop: 7, padding: 11, color: "#eef2f7", background: "#0b1118", border: "1px solid #344456", borderRadius: 9 }}>
            {NETWORKS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <div style={{ display: "grid", gap: 9 }}>
          {available.map((item, index) => <button key={item.info?.uuid || item.name + index} type="button" disabled={!!busy} onClick={() => connect(item)} style={{ display: "flex", alignItems: "center", gap: 12, padding: 12, textAlign: "left", border: "1px solid #344456", borderRadius: 10, background: "#182330", color: "inherit", cursor: busy ? "wait" : "pointer" }}>
            {item.icon ? <img src={item.icon} alt="" style={{ width: 26, height: 26, objectFit: "contain" }}/> : <Wallet size={24}/>}
            <span style={{ flex: 1, fontWeight: 600 }}>{item.name}</span>
            {busy === item.name ? <LoaderCircle size={17}/> : <span style={{ color: "#7f91a5", fontSize: 12 }}>Connect</span>}
          </button>)}
          {!available.length && <div style={{ padding: 14, border: "1px dashed #425267", borderRadius: 10, color: "#aab6c5", fontSize: 13 }}>No compatible {chain === "solana" ? "Solana" : "EVM"} wallet was detected. Unlock or install a compatible wallet, then reopen this window.</div>}
        </div>
        {error && <p role="alert" style={{ color: "#ff9b91", fontSize: 13, marginTop: 12 }}>{error}</p>}
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 16, color: "#8fa0b2", fontSize: 11 }}><ShieldCheck size={14}/> Secure wallet login · No token transfer or allowance request</div>
      </section>
    </div>}
    {error && !open && <span role="status" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 10002, width: 260, padding: 9, borderRadius: 8, background: "#281b20", color: "#ffb0aa", fontSize: 11 }}>{error}</span>}
  </>;
}
